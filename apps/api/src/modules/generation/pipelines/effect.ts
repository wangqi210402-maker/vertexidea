import {
  EFFECT_REAR_MAX_INPUT_IMAGES,
  EFFECT_REAR_SWAP_MODEL_KEY,
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
  clampEffectgenOutputCount,
  normalizeEffectgenResolution,
  normalizeEffectgenSwapMode,
  type EffectgenJobInput,
  type EffectgenResolution,
  type EffectgenSwapMode,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import type { ObjectStorePort } from '../../../infra/object-store.js'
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
import {
  buildSkipRecognitionPrompt,
  prepareJointEffectPrompt,
  type EffectView,
} from '../recognition/joint-effect.js'
import {
  effectReplacementPromptFor,
  rearUpscalePrompt,
} from '../prompts/effect-replacement.js'
import { orderReferenceImageUrls } from '../ref-order.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

/** GPT aspect ratios accepted for rear 1K (Shore APIMART_GPT_SIZES subset). */
const GPT_ASPECTS = new Set([
  'auto',
  '1:1',
  '3:2',
  '2:3',
  '4:3',
  '3:4',
  '5:4',
  '4:5',
  '16:9',
  '9:16',
  '2:1',
  '1:2',
  '21:9',
  '9:21',
  '3:1',
  '1:3',
])

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart channel disabled or missing API key')
  }
  // Channel gate: Banana / GPT models must be routable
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
): Promise<{ body: Buffer; mimeType: string }> {
  if (remoteUrl.startsWith('data:')) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(remoteUrl)
    if (!match) throw new Error('无效 data URI')
    const mimeType = match[1]?.trim() || 'image/png'
    const isB64 = Boolean(match[2])
    const data = match[3] ?? ''
    const body = isB64
      ? Buffer.from(data, 'base64')
      : Buffer.from(decodeURIComponent(data), 'utf8')
    return { body, mimeType }
  }
  const res = await fetchViaProxy(remoteUrl, { method: 'GET' }, proxyUrl)
  if (!res.ok) throw new Error(`下载上游媒体失败 (${res.status})`)
  let ab: ArrayBuffer
  try {
    ab = await res.arrayBuffer()
  } catch (err) {
    throw mapProxyBodyError(err, '下载上游媒体失败')
  }
  const headerType = res.headers.get('content-type')?.split(';')[0]?.trim()
  const mimeType =
    headerType && headerType !== 'application/octet-stream'
      ? headerType
      : 'image/png'
  return { body: Buffer.from(ab), mimeType }
}

async function persistImage(params: {
  objects: ObjectStorePort
  proxyUrl: string | null
  remoteUrl: string
  objectKey: string
}): Promise<ProviderOutput> {
  return withMediaIngest(async () => {
    const { objects, proxyUrl, remoteUrl, objectKey } = params
    const { body, mimeType } = await downloadMedia(remoteUrl, proxyUrl)
    const key = finalizeObjectKey(objectKey, mimeType, 'image')
    const put = await objects.put({ key, body, contentType: mimeType })
    let url = remoteUrl
    try {
      const signed = await objects.getSignedUrl(key)
      if (!(signed.startsWith('data:') && remoteUrl.startsWith('http'))) {
        url = signed
      }
    } catch {
      url = remoteUrl
    }
    return {
      id: newId('out'),
      kind: 'image',
      url,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType,
      meta: { sourceUrl: remoteUrl.startsWith('http') ? remoteUrl : undefined },
    }
  })
}

/** Persist buffer (e.g. intermediate rear 1K) and return a signed/data URL for next stage. */
async function putBufferAsUrl(params: {
  objects: ObjectStorePort
  body: Buffer
  mimeType: string
  objectKey: string
}): Promise<{ url: string; objectKey: string }> {
  return withMediaIngest(async () => {
    const key = finalizeObjectKey(params.objectKey, params.mimeType, 'image')
    const put = await params.objects.put({
      key,
      body: params.body,
      contentType: params.mimeType,
    })
    const url = await params.objects.getSignedUrl(put.key)
    return { url, objectKey: put.key }
  })
}

async function runApimartImage(params: {
  cfg: ApimartHttpConfig
  modelKey: string
  prompt: string
  imageUrls: string[]
  resolution: string
  size: string
  quality?: string
  onProgress?: (p: number) => void | Promise<void>
}): Promise<{ taskId: string; imageUrl: string }> {
  const body: Record<string, unknown> = {
    model: params.modelKey,
    prompt: params.prompt,
    n: 1,
    size: params.size,
    resolution: params.resolution,
  }
  if (params.quality) body.quality = params.quality
  if (params.imageUrls.length > 0) body.image_urls = params.imageUrls

  const created = await imageGenerations(params.cfg, body)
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

function resolveRatio(raw: string | undefined, forGpt: boolean): string {
  const ratio = (raw ?? 'auto').trim() || 'auto'
  if (forGpt) {
    if (ratio === 'auto') return '1:1'
    if (!GPT_ASPECTS.has(ratio)) {
      throw new Error(`后跟图不支持的比例 ${ratio}`)
    }
    return ratio
  }
  return ratio
}

function assertImageUrlBudget(imageUrls: string[], max: number): void {
  if (imageUrls.length > max) {
    throw new Error(
      `参考图合计 ${imageUrls.length} 张，超过当前生图模型上限 ${max} 张，请减少商品图后再试`,
    )
  }
}

async function generateStill(params: {
  ctx: GenerationPipelineContext
  cfg: ApimartHttpConfig
  prompt: string
  imageUrls: string[]
  resolution: EffectgenResolution
  modelKey: string
  ratio: string
  progressBase: number
}): Promise<{ output: ProviderOutput; providerRef: string }> {
  const { ctx, cfg } = params
  assertImageUrlBudget(params.imageUrls, EFFECT_STILL_MAX_INPUT_IMAGES)
  await ctx.channels.assertRoutable({
    channelId: 'apimart',
    modelKey: params.modelKey,
  })
  const { taskId, imageUrl } = await runApimartImage({
    cfg,
    modelKey: params.modelKey,
    prompt: params.prompt,
    imageUrls: params.imageUrls,
    resolution: params.resolution,
    size: params.ratio,
    onProgress: async (p) => {
      const mapped = Math.min(
        95,
        params.progressBase + Math.round((p / 100) * 40),
      )
      await ctx.onEvent({ type: 'progress', progress: mapped })
    },
  })
  const outId = newId('out')
  const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`
  const output = await persistImage({
    objects: ctx.objects,
    proxyUrl: cfg.proxyUrl ?? null,
    remoteUrl: imageUrl,
    objectKey,
  })
  output.id = outId
  return { output, providerRef: `apimart:${taskId}` }
}

/**
 * Effect shoe-swap pipeline (Shore-aligned):
 * DeepSeek joint recognition → EDIT_PROMPT inject → Banana 2.1
 * or rear: GPT 1K → optional Banana 2K/4K upscale.
 */
export const effectPipeline: GenerationPipeline = {
  id: 'reference_swap',
  features: ['effect'],

  async execute(ctx: GenerationPipelineContext) {
    const input = ctx.input as EffectgenJobInput
    const resolution = normalizeEffectgenResolution(input.resolution)
    const outputCount = clampEffectgenOutputCount(input.count)
    const swapMode: EffectgenSwapMode = normalizeEffectgenSwapMode(
      typeof input.swapMode === 'string' ? input.swapMode : null,
    )
    const modelKeyOverride =
      typeof input.modelKey === 'string' && input.modelKey.trim()
        ? input.modelKey.trim()
        : undefined

    await ctx.onEvent({ type: 'progress', progress: 5, message: 'recognition' })

    let prompt: string
    let view: EffectView | undefined

    const slotCounts = {
      modelCount: input.modelImageUrls?.length ?? 0,
      garmentCount: input.garmentImageUrls?.length ?? 0,
      backgroundCount: input.backgroundImageUrls?.length ?? 0,
    }
    if (input.skipRecognition) {
      const skipped = buildSkipRecognitionPrompt(
        input.productImageUrls.length,
        swapMode,
        slotCounts,
      )
      prompt = skipped.prompt
      view = input.forceView ?? skipped.view
      if (view === 'rear') {
        prompt = effectReplacementPromptFor(swapMode, 'rear', {
          productCount: input.productImageUrls.length,
          ...slotCounts,
        }).replace('{{EDIT_PROMPT}}', () => skipped.editPrompt)
      }
      console.info(
        JSON.stringify({
          event: 'joint_effect_recognition_skipped',
          jobId: ctx.jobId,
          view: view ?? 'other',
          swapMode,
        }),
      )
    } else {
      const deepseekCfg = await resolveDeepseekCfg(ctx)
      const recognized = await prepareJointEffectPrompt(
        {
          effectImageUrls: input.effectImageUrls,
          productImageUrls: input.productImageUrls,
          modelImageUrls: input.modelImageUrls,
          garmentImageUrls: input.garmentImageUrls,
          backgroundImageUrls: input.backgroundImageUrls,
          swapMode,
          userPrompt: input.userPrompt,
        },
        { detectRearView: true, cfg: deepseekCfg, swapMode },
      )
      prompt = recognized.prompt
      view = input.forceView ?? recognized.view
      console.info(
        JSON.stringify({
          event: 'joint_effect_recognition_ready',
          jobId: ctx.jobId,
          recognitionModel: 'deepseek-flash',
          promptLen: prompt.length,
          view: view ?? 'other',
          forceView: input.forceView ?? null,
          swapMode,
        }),
      )
    }

    await ctx.onEvent({ type: 'progress', progress: 25, message: 'generate' })

    const apimartCfg = await resolveApimartCfg(ctx)
    const refUrls = orderReferenceImageUrls('effect', {
      effectImageUrls: input.effectImageUrls,
      productImageUrls: input.productImageUrls,
      modelImageUrls: input.modelImageUrls,
      garmentImageUrls: input.garmentImageUrls,
      backgroundImageUrls: input.backgroundImageUrls,
      logoImageUrls: input.logoImageUrls,
    })

    // Non-rear: one Banana still per requested count. Recognition stays once.
    if (view !== 'rear') {
      const stillModel =
        modelKeyOverride ?? EFFECT_STILL_SWAP_MODEL_KEY
      const outputs: ProviderOutput[] = []
      const refs: string[] = []
      for (let i = 0; i < outputCount; i++) {
        const generated = await generateStill({
          ctx,
          cfg: apimartCfg,
          prompt,
          imageUrls: refUrls,
          resolution,
          modelKey: stillModel,
          ratio: resolveRatio(input.ratio, false),
          progressBase: 25 + Math.round((i / outputCount) * 60),
        })
        outputs.push(generated.output)
        refs.push(generated.providerRef)
      }
      await ctx.onEvent({ type: 'done', progress: 100, outputs })
      return { outputs, providerRef: refs.join('+') }
    }

    // Rear branch: GPT 1K → optional Banana 2K/4K upscale
    const rearModel = EFFECT_REAR_SWAP_MODEL_KEY
    await ctx.channels.assertRoutable({
      channelId: 'apimart',
      modelKey: rearModel,
    })
    const gptRatio = resolveRatio(input.ratio, true)

    console.info(
      JSON.stringify({
        event: 'effect_rear_swap_start',
        jobId: ctx.jobId,
        model: rearModel,
        resolution,
      }),
    )

    assertImageUrlBudget(refUrls, EFFECT_REAR_MAX_INPUT_IMAGES)
    const outputs: ProviderOutput[] = []
    const refs: string[] = []
    for (let i = 0; i < outputCount; i++) {
      const oneK = await runApimartImage({
        cfg: apimartCfg,
        modelKey: rearModel,
        prompt,
        imageUrls: refUrls,
        resolution: '1k',
        size: gptRatio,
        quality: 'medium',
        onProgress: async (p) => {
          const span = 70 / outputCount
          await ctx.onEvent({
            type: 'progress',
            progress: Math.min(
              95,
              Math.round(25 + i * span + (p / 100) * span),
            ),
          })
        },
      })

      if (resolution === '1K') {
        const outId = newId('out')
        const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`
        const output = await persistImage({
          objects: ctx.objects,
          proxyUrl: apimartCfg.proxyUrl ?? null,
          remoteUrl: oneK.imageUrl,
          objectKey,
        })
        output.id = outId
        output.meta = { ...(output.meta ?? {}), effectStage: 'rear_swap' }
        outputs.push(output)
        refs.push(`apimart:${oneK.taskId}`)
        continue
      }

      const upscaleTier = resolution as '2K' | '4K'
      const midKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/rear-1k-${i}`
      const mid = await withMediaIngest(async () => {
        const { body, mimeType } = await downloadMedia(
          oneK.imageUrl,
          apimartCfg.proxyUrl ?? null,
        )
        // Nested withMediaIngest is fine: putBufferAsUrl also gates; avoid double
        // hold by putting directly here.
        const key = finalizeObjectKey(midKey, mimeType, 'image')
        const put = await ctx.objects.put({
          key,
          body,
          contentType: mimeType,
        })
        const url = await ctx.objects.getSignedUrl(put.key)
        return { url, objectKey: put.key }
      })

      await ctx.onEvent({ type: 'progress', progress: 75, message: 'upscale' })
      const upscaleModel = EFFECT_STILL_SWAP_MODEL_KEY
      await ctx.channels.assertRoutable({
        channelId: 'apimart',
        modelKey: upscaleModel,
      })
      const upscaled = await runApimartImage({
        cfg: apimartCfg,
        modelKey: upscaleModel,
        prompt: rearUpscalePrompt(upscaleTier),
        imageUrls: [mid.url],
        resolution: upscaleTier,
        size: 'auto',
        onProgress: async (p) => {
          await ctx.onEvent({
            type: 'progress',
            progress: Math.min(95, 75 + Math.round((p / 100) * 20)),
          })
        },
      })

      const outId = newId('out')
      const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`
      const output = await persistImage({
        objects: ctx.objects,
        proxyUrl: apimartCfg.proxyUrl ?? null,
        remoteUrl: upscaled.imageUrl,
        objectKey,
      })
      output.id = outId
      output.meta = {
        ...(output.meta ?? {}),
        effectStage: 'rear_upscale',
        rearOneKKey: mid.objectKey,
        upscaleResolution: upscaleTier,
      }
      outputs.push(output)
      refs.push(`apimart:${oneK.taskId}+${upscaled.taskId}`)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: refs.join('+') }
  },
}
