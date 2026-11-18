import sharp from 'sharp'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  buyerShowWireAspect,
  parseBuyerShowJobInput,
  type BuyerShowJobInput,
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
import {
  recognizeDeepSeekImages,
  type DeepSeekRecognitionInput,
} from '../../channels/deepseek/recognize.js'
import type { ProviderOutput } from '../../providers/port.js'
import {
  BuyerShowPromptError,
  buildBuyerShowImagePrompt,
  buildBuyerShowRecognitionPrompt,
  buyerShowRefUrls,
  parseBuyerShowRecognition,
  type BuyerShowDossier,
  type BuyerShowShotPrompt,
} from '../prompts/buyer-show.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig> {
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
    proxyUrl: rt.proxyUrl,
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

/** JPEG ingest only. No studio lift or sharpen — keep the snapshot look. */
export async function finishBuyerShowStill(raw: Buffer): Promise<Buffer> {
  return sharp(raw, { failOn: 'none' })
    .rotate()
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer()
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
    timeoutMs: clampTimeoutMs(undefined, 'image'),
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
  shots: BuyerShowShotPrompt[]
}

/** One DeepSeek call. A bad prompt list is retried once. */
export async function recognizeBuyerShow(
  ctx: GenerationPipelineContext,
  input: BuyerShowJobInput,
): Promise<BuyerShowPrepared> {
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  const refs = buyerShowRefUrls(input)
  const prompt = buildBuyerShowRecognitionPrompt(input)
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await recognizeDeepSeekImages(deepseekCfg, {
      prompt,
      imageUrls: refs,
    } satisfies DeepSeekRecognitionInput)
    try {
      const parsed = parseBuyerShowRecognition(text, input)
      console.info(
        JSON.stringify({
          event: 'buyer_show_prompts_ready',
          jobId: ctx.jobId,
          images: refs.length,
          shots: parsed.shots.length,
          attempt,
        }),
      )
      return { ...parsed, refs }
    } catch (err) {
      if (!(err instanceof BuyerShowPromptError) || attempt === 1) throw err
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('买家秀提示词无效')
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
    const raw = await downloadMedia(imageUrl, apimartCfg.proxyUrl ?? null)
    const finished = await finishBuyerShowStill(raw)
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
        role: 'buyer-show',
        shot: shot.id,
        shotLabel: `第${shot.id}张`,
      },
    }
  })
  return { taskId, output }
}

/**
 * Legacy single-message path: write the prompts, then each still in order.
 * Phased queue messages call recognizeBuyerShow / renderBuyerShowShot.
 */
export const buyerShowPipeline: GenerationPipeline = {
  id: 'buyer_show',
  features: ['buyer-show'],

  async execute(ctx: GenerationPipelineContext) {
    const input = parseBuyerShowJobInput(ctx.input)
    await ctx.onEvent({ type: 'progress', progress: 5, message: '识别中' })
    const prepared = await recognizeBuyerShow(ctx, input)
    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    for (let index = 0; index < prepared.shots.length; index++) {
      const shot = prepared.shots[index]!
      const base = 20 + Math.round((index / prepared.shots.length) * 70)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: `第${shot.id}张`,
      })
      const rendered = await renderBuyerShowShot(ctx, input, prepared, shot)
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
