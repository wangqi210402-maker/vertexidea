import sharp from 'sharp'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  modelWhitePoseLabel,
  modelWhitePosesForRounds,
  parseModelWhiteJobInput,
  type ModelWhiteJobInput,
  type ModelWhitePoseId,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import {
  clampTimeoutMs,
  extractMediaUrls,
} from '../../channels/debug-shared.js'
import {
  fetchViaProxy,
  mapProxyBodyError,
} from '../../channels/egress/proxy-fetch.js'
import type { ProviderOutput } from '../../providers/port.js'
import { prepareWhiteBgDossier } from '../recognition/white-bg.js'
import { orderWhiteBgRefs, type WhiteBgDossier } from '../prompts/white-bg.js'
import { buildModelWhitePosePrompt } from '../prompts/model-white.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart channel disabled or missing API key')
  }
  await ctx.channels.assertRoutable({
    channelId: 'apimart',
    modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
  })
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function resolveDeepseekCfg(ctx: GenerationPipelineContext) {
  const rt = await ctx.channels.resolveRuntime('deepseek')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('deepseek channel disabled or missing API key')
  }
  await ctx.channels.assertChannelLive('deepseek')
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function downloadMedia(
  remoteUrl: string,
  proxyUrl: string | null,
): Promise<Buffer> {
  if (remoteUrl.startsWith('data:')) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(remoteUrl)
    if (!match) throw new Error('无效 data URI')
    const isB64 = Boolean(match[2])
    const data = match[3] ?? ''
    return isB64
      ? Buffer.from(data, 'base64')
      : Buffer.from(decodeURIComponent(data), 'utf8')
  }
  const res = await fetchViaProxy(remoteUrl, { method: 'GET' }, proxyUrl)
  if (!res.ok) throw new Error(`下载上游媒体失败 (${res.status})`)
  try {
    return Buffer.from(await res.arrayBuffer())
  } catch (err) {
    throw mapProxyBodyError(err, '下载上游媒体失败')
  }
}

/**
 * motoutu finish only: global ×1.05 and a light unsharp mask.
 * No edge feathering, no mask whitening, no skin filter.
 * JPEG q98, 4:4:4.
 */
export async function finishModelWhiteStill(raw: Buffer): Promise<Buffer> {
  return sharp(raw, { failOn: 'none' })
    .rotate()
    .linear(1.05, 0)
    .sharpen({ sigma: 0.8, m1: 1, m2: 1.55, x1: 3 })
    .jpeg({ quality: 98, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

async function runApimartImage(params: {
  cfg: ApimartHttpConfig
  prompt: string
  imageUrls: string[]
  resolution: string
}): Promise<{ taskId: string; imageUrl: string }> {
  if (params.imageUrls.length > EFFECT_STILL_MAX_INPUT_IMAGES) {
    throw new Error(
      `参考图 ${params.imageUrls.length} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
    )
  }
  const created = await imageGenerations(params.cfg, {
    model: EFFECT_STILL_SWAP_MODEL_KEY,
    prompt: params.prompt,
    n: 1,
    size: '2:3',
    resolution: params.resolution,
    image_urls: params.imageUrls,
  })
  const { taskId, payload } = await awaitApimartTaskResult({
    cfg: params.cfg,
    created,
    timeoutMs: clampTimeoutMs(undefined, 'image'),
  })
  const urls = extractMediaUrls(payload, 'image')
  if (urls.length === 0) {
    throw new Error(`APIMart 图片任务完成但无可用 URL · taskId=${taskId}`)
  }
  return { taskId, imageUrl: urls[0]! }
}

export function orderModelWhiteRefs(
  input: ModelWhiteJobInput,
  dossier: WhiteBgDossier,
): string[] {
  const shoes = orderWhiteBgRefs(input.productImageUrls, dossier.primaryIndex)
  return [
    input.identityImageUrl,
    input.fullbodyImageUrl,
    ...shoes,
    ...(input.garmentImageUrl ? [input.garmentImageUrl] : []),
  ]
}

export async function recognizeModelWhite(
  ctx: GenerationPipelineContext,
  input: ModelWhiteJobInput,
): Promise<{ dossier: WhiteBgDossier; refs: string[] }> {
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  const dossier = await prepareWhiteBgDossier(
    { imageUrls: input.productImageUrls, userPrompt: input.userPrompt },
    { cfg: deepseekCfg },
  )
  const refs = orderModelWhiteRefs(input, dossier)
  console.info(
    JSON.stringify({
      event: 'model_white_recognition_ready',
      jobId: ctx.jobId,
      images: refs.length,
      garment: Boolean(input.garmentImageUrl),
    }),
  )
  return { dossier, refs }
}

/** One APIMart still. Does not write job progress; the caller owns that. */
export async function renderModelWhitePose(
  ctx: GenerationPipelineContext,
  input: ModelWhiteJobInput,
  prepared: { dossier: WhiteBgDossier; refs: string[]; wardrobe?: string },
  pose: ModelWhitePoseId,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const label = modelWhitePoseLabel(pose)
  const apimartCfg = await resolveApimartCfg(ctx)
  const prompt = buildModelWhitePosePrompt({
    pose,
    dossier: prepared.dossier,
    productCount: input.productImageUrls.length,
    hasGarment: Boolean(input.garmentImageUrl),
    hemNote: input.hemNote,
    userPrompt: input.userPrompt,
  })
  const { taskId, imageUrl } = await runApimartImage({
    cfg: apimartCfg,
    prompt,
    imageUrls: prepared.refs,
    resolution: input.resolution,
  })
  const output = await withMediaIngest(async () => {
    const raw = await downloadMedia(imageUrl, apimartCfg.proxyUrl ?? null)
    const finished = await finishModelWhiteStill(raw)
    const outId = newId('out')
    const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}.jpg`
    const put = await ctx.objects.put({
      key: objectKey,
      body: finished,
      contentType: 'image/jpeg',
    })
    const url = await ctx.objects.getSignedUrl(put.key)
    return {
      id: outId,
      kind: 'image' as const,
      url,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType: 'image/jpeg',
      meta: {
        role: 'model-white',
        pose,
        poseLabel: label,
      },
    }
  })
  return { taskId, output }
}

/**
 * Legacy single-message path: one dossier, then the six motoutu poses in order.
 * Phased queue messages call recognizeModelWhite / renderModelWhitePose.
 */
export const modelWhitePipeline: GenerationPipeline = {
  id: 'model_white',
  features: ['model-white'],

  async execute(ctx: GenerationPipelineContext) {
    const input = parseModelWhiteJobInput(ctx.input)
    await ctx.onEvent({ type: 'progress', progress: 5, message: 'recognition' })
    const prepared = await recognizeModelWhite(ctx, input)
    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    const poses = modelWhitePosesForRounds(input.rounds)
    for (let index = 0; index < poses.length; index++) {
      const pose = poses[index]!
      const base = 20 + Math.round((index / poses.length) * 70)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: modelWhitePoseLabel(pose),
      })
      const rendered = await renderModelWhitePose(ctx, input, prepared, pose)
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
