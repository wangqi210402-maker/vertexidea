import {
  parseVideoCapabilities,
  parseVideogenJobInput,
  resolveVideoWireParams,
  resolveVideogenReferenceDurationSec,
  type VideogenJobInput,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  videoGenerations,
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
import type { ProviderExecuteResult, ProviderOutput } from '../../providers/port.js'
import type { QixingHttpConfig } from '../../channels/qixing/http.js'
import {
  buildVideogenReverseSystemPrompt,
  buildVideogenReverseUserText,
  normalizeVideogenPromptDurations,
} from '../prompts/videogen-reverse.js'
import { probeHttpVideoDurationSec } from '../videogen-duration.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'
import { buildVideogenRefBinding } from '../videogen-ref-binding.js'
import {
  understandVideogenWithFallback,
  VIDEOGEN_REVERSE_MODEL,
} from '../videogen-understand.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart channel disabled or missing API key')
  }
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function resolveQixingCfg(
  ctx: GenerationPipelineContext,
): Promise<QixingHttpConfig | null> {
  try {
    const rt = await ctx.channels.resolveRuntime('qixing')
    if (!rt?.enabled || !rt.apiKey) return null
    return {
      baseUrl: rt.baseUrl,
      apiKey: rt.apiKey,
      proxyUrl: rt.proxyUrl,
    }
  } catch {
    return null
  }
}

function asVideogenInput(ctx: GenerationPipelineContext): VideogenJobInput {
  return parseVideogenJobInput(ctx.input)
}

/**
 * Client measurement in seconds. `referenceDurationMs` wins over a legacy
 * `duration` field so a duration picker cannot override the file length.
 */
function clientMeasuredSec(input: VideogenJobInput): number | null {
  if (
    typeof input.referenceDurationMs === 'number' &&
    Number.isFinite(input.referenceDurationMs) &&
    input.referenceDurationMs > 0
  ) {
    return input.referenceDurationMs / 1000
  }
  if (input.duration != null && input.duration > 0) return input.duration
  return null
}

async function downloadMedia(
  remoteUrl: string,
  proxyUrl: string | null,
): Promise<{ body: Buffer; mimeType: string }> {
  if (remoteUrl.startsWith('data:')) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(remoteUrl)
    if (!match) throw new Error('无效 data URI')
    const mimeType = match[1]?.trim() || 'video/mp4'
    const isB64 = Boolean(match[2])
    const data = match[3] ?? ''
    const body = isB64
      ? Buffer.from(data, 'base64')
      : Buffer.from(decodeURIComponent(data), 'utf8')
    return { body, mimeType }
  }
  let res: Response
  try {
    res = await fetchViaProxy(remoteUrl, { method: 'GET' }, proxyUrl)
  } catch (err) {
    throw mapProxyBodyError(err, '下载视频')
  }
  if (!res.ok) throw new Error(`下载视频失败 HTTP ${res.status}`)
  const mimeType = res.headers.get('content-type') || 'video/mp4'
  const body = Buffer.from(await res.arrayBuffer())
  return { body, mimeType }
}

async function persistVideo(params: {
  objects: GenerationPipelineContext['objects']
  proxyUrl: string | null
  remoteUrl: string
  objectKey: string
}): Promise<ProviderOutput> {
  return withMediaIngest(async () => {
    const { body, mimeType } = await downloadMedia(
      params.remoteUrl,
      params.proxyUrl,
    )
    const put = await params.objects.put({
      key: params.objectKey,
      body,
      contentType: mimeType,
    })
    const url = await params.objects.getSignedUrl(params.objectKey)
    return {
      id: '',
      kind: 'video',
      url,
      objectKey: params.objectKey,
      bucket: put.bucket,
      mimeType,
    }
  })
}

/**
 * Videogen shoe-swap: Gemini multimodal reverse → Wan/Seedance with refs.
 */
export const videogenShoeSwapPipeline: GenerationPipeline = {
  id: 'videogen_shoe_swap',
  features: ['generate', 'shoe_swap'],

  async execute(ctx): Promise<ProviderExecuteResult> {
    const input = asVideogenInput(ctx)
    await ctx.onEvent({ type: 'progress', progress: 5, message: 'binding' })

    const binding = buildVideogenRefBinding({
      mode: input.mode,
      shoeUrls: input.shoeImageUrls,
      apparelUrls: input.apparelImageUrls,
      faceUrls: input.faceImageUrls,
      videoUrls: [input.videoUrl],
    })

    const probePromise = probeHttpVideoDurationSec(input.videoUrl)

    await ctx.onEvent({
      type: 'progress',
      progress: 8,
      message: 'resolve-model',
    })
    const route = await ctx.channels.assertJobRoute({
      modelId: input.modelId,
    })
    if (!route) {
      throw new Error('视频模型不可路由')
    }
    if (route.channelId !== 'apimart') {
      throw new Error(
        `视频换鞋成片本期仅支持 apimart（当前通道 ${route.channelId}）`,
      )
    }
    const resolved = await ctx.channels.resolveExecuteModel({
      channelId: route.channelId,
      modelId: input.modelId,
    })
    const modelKey = resolved.modelKey
    const capabilities = (resolved.capabilities ?? {}) as Record<
      string,
      unknown
    >
    const caps = parseVideoCapabilities(capabilities)

    const probed = await probePromise
    const measured = probed ?? clientMeasuredSec(input)
    if (measured == null) {
      throw new Error('无法读取参考视频时长')
    }
    const unclampedSec = resolveVideogenReferenceDurationSec(measured)
    const durationSec = resolveVideogenReferenceDurationSec(
      measured,
      caps.maxDuration,
    )
    if (durationSec !== unclampedSec) {
      console.warn(
        `[videogen] reference duration ${unclampedSec}s clamped to model max ${durationSec}s`,
      )
    }

    const systemPrompt = buildVideogenReverseSystemPrompt({
      mode: input.mode,
      durationSec,
      slotLegend: binding.slotLegend,
    })
    const userText = buildVideogenReverseUserText({
      durationSec,
      userPrompt: input.userPrompt,
      partLabels: binding.userPartLabels,
    })

    await ctx.onEvent({ type: 'progress', progress: 12, message: 'reverse' })
    const apimart = await resolveApimartCfg(ctx)
    await ctx.channels.assertRoutable({
      channelId: 'apimart',
      modelKey: VIDEOGEN_REVERSE_MODEL,
    })
    const qixing = await resolveQixingCfg(ctx)
    if (qixing) {
      try {
        await ctx.channels.assertRoutable({
          channelId: 'qixing',
          modelKey: VIDEOGEN_REVERSE_MODEL,
        })
      } catch {
        /* fallback optional */
      }
    }

    const reverse = await understandVideogenWithFallback(
      {
        systemPrompt,
        userText,
        images: binding.images,
        videos: binding.videos,
        apimart,
        qixing,
      },
      binding.userPartLabels,
    )

    const wire = resolveVideoWireParams(caps, {
      aspectRatio: input.aspect,
      resolution: input.resolution,
      generateAudio:
        input.generateAudio != null
          ? input.generateAudio
          : reverse.generateAudio,
    })
    const generationPrompt = normalizeVideogenPromptDurations(
      reverse.prompt,
      durationSec,
    )

    // Cap ref counts softly — adapter/upstream may reject oversized batches.
    const MAX_REF_IMAGES = 8
    const MAX_REF_VIDEOS = 2
    const refImages = binding.images.slice(0, MAX_REF_IMAGES)
    const refVideos = binding.videos.slice(0, MAX_REF_VIDEOS)
    if (refImages.length < binding.images.length) {
      console.warn(
        `[videogen] truncated reference images ${binding.images.length} → ${refImages.length}`,
      )
    }
    if (refVideos.length < binding.videos.length) {
      console.warn(
        `[videogen] truncated reference videos ${binding.videos.length} → ${refVideos.length}`,
      )
    }

    const videoBody: Record<string, unknown> = {
      model: modelKey,
      prompt: generationPrompt,
      images: refImages.map((i) => ({
        url: i.url,
        role: 'reference_image',
      })),
      videos: refVideos.map((v) => ({
        url: v.url,
        role: 'reference_video',
      })),
    }
    if (wire.size) {
      videoBody.size = wire.size
      videoBody.aspect_ratio = wire.size
    } else if (wire.aspectRatio) {
      videoBody.aspect_ratio = wire.aspectRatio
    }
    if (wire.resolution) videoBody.resolution = wire.resolution
    videoBody.duration = durationSec
    if (typeof wire.generateAudio === 'boolean') {
      videoBody.generate_audio = wire.generateAudio
      videoBody.audio = wire.generateAudio
    }

    await ctx.onEvent({ type: 'progress', progress: 55, message: 'generate' })
    const created = await videoGenerations(apimart, videoBody)
    const { taskId, payload } = await awaitApimartTaskResult({
      cfg: apimart,
      created,
      timeoutMs: clampTimeoutMs(undefined, 'video'),
      onProgress: async (progress) => {
        const mapped = Math.min(90, 55 + Math.round((progress / 100) * 35))
        await ctx.onEvent({ type: 'progress', progress: mapped })
      },
    })

    const urls = extractMediaUrls(payload, 'video')
    if (urls.length === 0) {
      throw new Error(`APIMart 视频任务完成但无可用 URL · taskId=${taskId}`)
    }

    const outId = newId('out')
    const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}.mp4`
    const output = await persistVideo({
      objects: ctx.objects,
      proxyUrl: apimart.proxyUrl ?? null,
      remoteUrl: urls[0]!,
      objectKey,
    })
    output.id = outId
    output.durationMs = durationSec * 1000
    output.meta = {
      videogenReverse: {
        name: reverse.name,
        provider: reverse.provider,
        modelId: reverse.modelId,
        needsDialogue: reverse.needsDialogue,
        generateAudio: reverse.generateAudio,
        prompt: generationPrompt,
        slotLegend: binding.slotLegend,
        userPrompt: input.userPrompt ?? null,
        durationSec,
        durationSource: probed != null ? 'ffprobe' : 'client',
        durationClamped: durationSec !== unclampedSec,
      },
    }

    await ctx.onEvent({
      type: 'done',
      progress: 100,
      outputs: [output],
    })
    return { outputs: [output], providerRef: `apimart:${taskId}` }
  },
}
