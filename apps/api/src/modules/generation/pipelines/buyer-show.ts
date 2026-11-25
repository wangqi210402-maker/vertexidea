import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  buyerShowShotIds,
  buyerShowWireAspect,
  parseBuyerShowJobInput,
  type BuyerShowJobInput,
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
import {
  recognizeDeepSeekImages,
  type DeepSeekRecognitionInput,
} from '../../channels/deepseek/recognize.js'
import type { ProviderOutput } from '../../providers/port.js'
import {
  BuyerShowPromptError,
  buildBuyerShowImagePrompt,
  buildBuyerShowRecognitionPrompt,
  buildBuyerShowShotPrompt,
  buyerShowRefUrls,
  parseBuyerShowDossier,
  parseBuyerShowShotPrompt,
  type BuyerShowDossier,
  type BuyerShowShotPrompt,
} from '../prompts/buyer-show.js'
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
  aspectRatio: string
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
    size: params.aspectRatio,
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

export type BuyerShowPrepared = {
  dossier: BuyerShowDossier
  refs: string[]
}

async function askDeepSeek(
  ctx: GenerationPipelineContext,
  prompt: string,
  imageUrls: string[],
): Promise<string> {
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  return recognizeDeepSeekImages(deepseekCfg, {
    prompt,
    imageUrls,
  } satisfies DeepSeekRecognitionInput)
}

/** One DeepSeek call. Reads the references and does not write shot prompts. */
export async function recognizeBuyerShow(
  ctx: GenerationPipelineContext,
  input: BuyerShowJobInput,
): Promise<BuyerShowPrepared> {
  const refs = buyerShowRefUrls(input)
  const prompt = buildBuyerShowRecognitionPrompt(input)
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await askDeepSeek(ctx, prompt, refs)
    try {
      const dossier = parseBuyerShowDossier(text, input)
      console.info(
        JSON.stringify({
          event: 'buyer_show_dossier_ready',
          jobId: ctx.jobId,
          images: refs.length,
          attempt,
        }),
      )
      return { dossier, refs }
    } catch (err) {
      if (!(err instanceof BuyerShowPromptError) || attempt === 1) throw err
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('种草素材提示词无效')
}

/** One DeepSeek call for this still. A bad prompt is retried once. */
export async function writeBuyerShowShotPrompt(
  ctx: GenerationPipelineContext,
  input: BuyerShowJobInput,
  prepared: BuyerShowPrepared,
  shotId: string,
): Promise<BuyerShowShotPrompt> {
  if (!buyerShowShotIds(input.count).includes(shotId)) {
    throw new Error('镜头无效')
  }
  if (prepared.refs.length < 1) {
    throw new Error('识图档案已失效，请重新提交')
  }
  const prompt = buildBuyerShowShotPrompt({
    input,
    dossier: prepared.dossier,
    shotId,
  })
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await askDeepSeek(ctx, prompt, prepared.refs)
    try {
      const shot = parseBuyerShowShotPrompt(text, shotId)
      console.info(
        JSON.stringify({
          event: 'buyer_show_shot_prompt_ready',
          jobId: ctx.jobId,
          shot: shotId,
          attempt,
        }),
      )
      return shot
    } catch (err) {
      if (!(err instanceof BuyerShowPromptError) || attempt === 1) throw err
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('种草素材提示词无效')
}

/** One APIMart still. Does not write job progress; the caller owns that. */
export async function renderBuyerShowShot(
  ctx: GenerationPipelineContext,
  input: BuyerShowJobInput,
  prepared: BuyerShowPrepared,
  shot: BuyerShowShotPrompt,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const apimartCfg = await resolveApimartCfg(ctx)
  const prompt = buildBuyerShowImagePrompt({
    input,
    dossier: prepared.dossier,
    shot,
  })
  const { taskId, imageUrl } = await runApimartImage({
    cfg: apimartCfg,
    prompt,
    imageUrls: prepared.refs,
    resolution: input.resolution,
    aspectRatio: buyerShowWireAspect(input.aspectRatio),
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
        role: 'buyer-show',
        shot: shot.id,
        shotLabel: `第${shot.id}张`,
      },
    }
  })
  return { taskId, output }
}

/**
 * Fallback path: one dossier, then one prompt call and one still per count.
 * The live queue calls recognizeBuyerShow, then writeBuyerShowShotPrompt per shot.
 */
export const buyerShowPipeline: GenerationPipeline = {
  id: 'buyer_show',
  features: ['buyer-show'],

  async execute(ctx: GenerationPipelineContext) {
    const input = parseBuyerShowJobInput(ctx.input)
    await ctx.onEvent({ type: 'progress', progress: 5, message: '识别中' })
    const prepared = await recognizeBuyerShow(ctx, input)
    const shotIds = buyerShowShotIds(input.count)
    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    for (let index = 0; index < shotIds.length; index++) {
      const shotId = shotIds[index]!
      const base = 20 + Math.round((index / shotIds.length) * 70)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: `第${shotId}张`,
      })
      const shot = await writeBuyerShowShotPrompt(ctx, input, prepared, shotId)
      const rendered = await renderBuyerShowShot(ctx, input, prepared, shot)
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
