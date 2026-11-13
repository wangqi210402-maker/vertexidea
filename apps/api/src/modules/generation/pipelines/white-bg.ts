import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  parseWhiteBgJobInput,
  whiteBgAngleLabel,
  whiteBgDeliverySlots,
  type WhiteBgAngleId,
  type WhiteBgJobInput,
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
import {
  buildWhiteBgAnglePrompt,
  orderWhiteBgRefs,
  type WhiteBgDossier,
} from '../prompts/white-bg.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'
import { cleanWhiteBgPair } from '../white-bg-clean.js'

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

async function runApimartImage(params: {
  cfg: ApimartHttpConfig
  prompt: string
  imageUrls: string[]
  resolution: string
  onProgress?: (p: number) => void | Promise<void>
}): Promise<{ taskId: string; imageUrl: string }> {
  if (params.imageUrls.length > EFFECT_STILL_MAX_INPUT_IMAGES) {
    throw new Error(
      `商品图 ${params.imageUrls.length} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
    )
  }
  const created = await imageGenerations(params.cfg, {
    model: EFFECT_STILL_SWAP_MODEL_KEY,
    prompt: params.prompt,
    n: 1,
    size: '1:1',
    resolution: params.resolution,
    image_urls: params.imageUrls,
  })
  const { taskId, payload } = await awaitApimartTaskResult({
    cfg: params.cfg,
    created,
    timeoutMs: clampTimeoutMs(undefined, 'image'),
    onProgress: params.onProgress,
  })
  const urls = extractMediaUrls(payload, 'image')
  if (urls.length === 0) {
    throw new Error(`APIMart 图片任务完成但无可用 URL · taskId=${taskId}`)
  }
  return { taskId, imageUrl: urls[0]! }
}

async function putJpeg(params: {
  ctx: GenerationPipelineContext
  body: Buffer
  objectKey: string
}): Promise<{ key: string; bucket: string; url: string }> {
  const put = await params.ctx.objects.put({
    key: params.objectKey,
    body: params.body,
    contentType: 'image/jpeg',
  })
  const url = await params.ctx.objects.getSignedUrl(put.key)
  return { key: put.key, bucket: put.bucket, url }
}

export async function recognizeWhiteBg(
  ctx: GenerationPipelineContext,
  input: WhiteBgJobInput,
): Promise<{ dossier: WhiteBgDossier; refs: string[] }> {
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  const dossier = await prepareWhiteBgDossier(
    { imageUrls: input.imageUrls, userPrompt: input.userPrompt },
    { cfg: deepseekCfg },
  )
  const refs = orderWhiteBgRefs(input.imageUrls, dossier.primaryIndex)
  console.info(
    JSON.stringify({
      event: 'white_bg_recognition_ready',
      jobId: ctx.jobId,
      angles: input.angles,
      images: refs.length,
      primaryIndex: dossier.primaryIndex,
    }),
  )
  return { dossier, refs }
}

/** One APIMart still. Does not write job progress; the caller owns that. */
export async function renderWhiteBgAngle(
  ctx: GenerationPipelineContext,
  input: WhiteBgJobInput,
  prepared: { dossier: WhiteBgDossier; refs: string[] },
  angle: WhiteBgAngleId,
  round = 1,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const label = whiteBgAngleLabel(angle)
  const roundIndex =
    Number.isFinite(round) && round >= 1 ? Math.trunc(round) : 1
  const apimartCfg = await resolveApimartCfg(ctx)
  const prompt = buildWhiteBgAnglePrompt(angle, prepared.dossier, input.userPrompt)
  const { taskId, imageUrl } = await runApimartImage({
    cfg: apimartCfg,
    prompt,
    imageUrls: prepared.refs,
    resolution: input.resolution,
  })
  const persisted = await withMediaIngest(async () => {
    const raw = await downloadMedia(imageUrl, apimartCfg.proxyUrl ?? null)
    const cleaned = await cleanWhiteBgPair(raw)
    const studioId = newId('out')
    const mainId = newId('out')
    const studioKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${studioId}.jpg`
    const mainKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${mainId}.jpg`
    const studio = await putJpeg({
      ctx,
      body: cleaned.studio,
      objectKey: studioKey,
    })
    const main = await putJpeg({
      ctx,
      body: cleaned.main,
      objectKey: mainKey,
    })
    return {
      mainId,
      studio,
      main,
      skippedMask: cleaned.skippedMask,
    }
  })
  return {
    taskId,
    output: {
      id: persisted.mainId,
      kind: 'image',
      url: persisted.main.url,
      objectKey: persisted.main.key,
      bucket: persisted.main.bucket,
      mimeType: 'image/jpeg',
      width: 800,
      height: 800,
      meta: {
        role: 'main-800',
        angle,
        round: roundIndex,
        angleLabel: label,
        skippedMask: persisted.skippedMask,
        studioObjectKey: persisted.studio.key,
        studioWidth: 2048,
        studioHeight: 2048,
      },
    },
  }
}

/**
 * Legacy single-message path: one dossier, then each angle in order.
 * Phased queue messages call recognizeWhiteBg / renderWhiteBgAngle instead.
 * Create path must not call recognition.
 */
export const whiteBgPipeline: GenerationPipeline = {
  id: 'white_bg',
  features: ['white-bg'],

  async execute(ctx: GenerationPipelineContext) {
    const input: WhiteBgJobInput = parseWhiteBgJobInput(ctx.input)
    await ctx.onEvent({ type: 'progress', progress: 5, message: 'recognition' })
    const prepared = await recognizeWhiteBg(ctx, input)

    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    const slots = whiteBgDeliverySlots(input.angles, input.rounds)
    const total = slots.length

    for (let index = 0; index < total; index++) {
      const slot = slots[index]!
      const base = 20 + Math.round((index / total) * 70)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: whiteBgAngleLabel(slot.angle),
      })
      const rendered = await renderWhiteBgAngle(
        ctx,
        input,
        prepared,
        slot.angle,
        slot.round,
      )
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
      const mapped = Math.min(92, base + Math.round(60 / total))
      await ctx.onEvent({ type: 'progress', progress: mapped })
    }

    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
