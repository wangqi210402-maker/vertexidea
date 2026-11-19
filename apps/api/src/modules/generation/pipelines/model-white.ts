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
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import { extractMediaUrls } from '../../channels/debug-shared.js'
import type { InboundClient } from '../../channels/egress/inbound.js'
import type { ProviderOutput } from '../../providers/port.js'
import { prepareWhiteBgDossier } from '../recognition/white-bg.js'
import { orderWhiteBgRefs, type WhiteBgDossier } from '../prompts/white-bg.js'
import { buildModelWhitePosePrompt } from '../prompts/model-white.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig & { inbound: InboundClient }> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart 通道未启用或缺少密钥')
  }
  await ctx.channels.assertRoutable({
    channelId: 'apimart',
    modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
  })
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    outbound: rt.outbound,
    inbound: rt.inbound,
  }
}

async function resolveDeepseekCfg(ctx: GenerationPipelineContext) {
  const rt = await ctx.channels.resolveRuntime('deepseek')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('deepseek 通道未启用或缺少密钥')
  }
  await ctx.channels.assertChannelLive('deepseek')
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    outbound: rt.outbound,
  }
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
    const { body, mimeType } = await apimartCfg.inbound.download(imageUrl, {
      fallback: 'image',
    })
    const outId = newId('out')
    const objectKey = finalizeObjectKey(
      `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`,
      mimeType,
      'image',
    )
    const put = await ctx.objects.put({
      key: objectKey,
      body,
      contentType: mimeType,
    })
    const url = await ctx.objects.getSignedUrl(put.key)
    return {
      id: outId,
      kind: 'image' as const,
      url,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType,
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
    await ctx.onEvent({ type: 'progress', progress: 5, message: '识别中' })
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
