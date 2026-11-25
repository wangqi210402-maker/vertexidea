import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  modelWhiteDeliveryPoses,
  parseModelWhiteJobInput,
  type ModelWhiteJobInput,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import { chatCompletions } from '../../channels/deepseek/http.js'
import { DEEPSEEK_RECOGNITION_MODEL } from '../../channels/deepseek/recognize.js'
import { extractMediaUrls } from '../../channels/debug-shared.js'
import type { InboundClient } from '../../channels/egress/inbound.js'
import type { ProviderOutput } from '../../providers/port.js'
import { prepareWhiteBgDossier } from '../recognition/white-bg.js'
import { orderWhiteBgRefs, type WhiteBgDossier } from '../prompts/white-bg.js'
import {
  assignModelWhiteSeats,
  buildModelWhitePromptWriterMessages,
  buildModelWhiteStills,
  ModelWhitePromptError,
  type ModelWhiteStill,
} from '../prompts/model-white.js'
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

function contentFromResponse(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const choices = (data as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const message = (choices[0] as { message?: { content?: unknown } })?.message
  const content = message?.content
  return typeof content === 'string' ? content.trim() : ''
}

/**
 * One DeepSeek call after the shoe dossier.
 * It returns one standing prompt and one sitting prompt per round.
 */
export async function writeModelWhiteStills(
  ctx: GenerationPipelineContext,
  input: ModelWhiteJobInput,
  dossier: WhiteBgDossier,
  random: () => number = Math.random,
): Promise<ModelWhiteStill[]> {
  const seats = assignModelWhiteSeats(input.rounds, random)
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  const messages = buildModelWhitePromptWriterMessages({ input, dossier, seats })
  let lastError: Error | null = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const payload = await chatCompletions(deepseekCfg, {
      model: DEEPSEEK_RECOGNITION_MODEL,
      messages,
      max_tokens: 16_384,
      temperature: 0.9,
    })
    const content = contentFromResponse(payload)
    if (!content) {
      lastError = new Error('DeepSeek 没有写白底模特提示词')
      continue
    }
    try {
      const stills = buildModelWhiteStills({
        raw: content,
        rounds: input.rounds,
        seats,
        dossier,
        productCount: input.productImageUrls.length,
        hasGarment: Boolean(input.garmentImageUrl),
        hemNote: input.hemNote,
        userPrompt: input.userPrompt,
      })
      console.info(
        JSON.stringify({
          event: 'model_white_prompts_ready',
          jobId: ctx.jobId,
          rounds: input.rounds,
          seats,
          names: stills.map((still) => still.poseName),
        }),
      )
      return stills
    } catch (err) {
      if (!(err instanceof ModelWhitePromptError)) throw err
      lastError = err
    }
  }
  throw lastError ?? new Error('DeepSeek 没有写白底模特提示词')
}

/** One APIMart still. Does not write job progress; the caller owns that. */
export async function renderModelWhitePose(
  ctx: GenerationPipelineContext,
  input: ModelWhiteJobInput,
  prepared: { refs: string[] },
  still: ModelWhiteStill,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const apimartCfg = await resolveApimartCfg(ctx)
  const prompt = still.prompt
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
        pose: still.id,
        poseLabel: still.poseName,
        poseName: still.poseName,
        label: still.poseName,
      },
    }
  })
  return { taskId, output }
}

/**
 * Legacy single-message path: one dossier, one prompt pass, then each still.
 * Phased queue messages call recognize, write, then render.
 */
export const modelWhitePipeline: GenerationPipeline = {
  id: 'model_white',
  features: ['model-white'],

  async execute(ctx: GenerationPipelineContext) {
    const input = parseModelWhiteJobInput(ctx.input)
    await ctx.onEvent({ type: 'progress', progress: 5, message: '识别中' })
    const prepared = await recognizeModelWhite(ctx, input)
    const written = await writeModelWhiteStills(ctx, input, prepared.dossier)
    const poses = modelWhiteDeliveryPoses(input)
    const stills = written.filter((still) => poses.includes(still.id))
    if (stills.length !== poses.length) throw new Error('姿势无效')
    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    for (let index = 0; index < stills.length; index++) {
      const still = stills[index]!
      const base = 20 + Math.round((index / stills.length) * 70)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: still.poseName,
      })
      const rendered = await renderModelWhitePose(ctx, input, prepared, still)
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
