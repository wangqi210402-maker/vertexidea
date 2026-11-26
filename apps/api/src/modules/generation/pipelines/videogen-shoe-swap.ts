import {
  assertSeedance25ReferenceVideoDuration,
  assertWan30ReferenceDurationBudget,
  isApimartSeedance25ModelKey,
  isApimartWan30ModelKey,
  parseVideoCapabilities,
  parseVideogenJobInput,
  resolveVideoWireParams,
  resolveVideogenReferenceDurationSec,
  SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC,
  SEEDANCE25_REF_IMAGE_MAX_EDGE,
  toApimartSeedanceReferencePrompt,
  toApimartWanReferencePrompt,
  WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC,
  type VideogenJobInput,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import { clampUpstreamReferenceImage } from '../../../infra/upstream-image-bounds.js'
import { maybeRewriteMp4Faststart } from '../../../infra/video-progressive.js'
import {
  awaitApimartTaskResult,
  videoGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import { ensureSeedanceAvatar } from '../../channels/apimart/seedance-private-avatar.js'
import { extractMediaUrls } from '../../channels/debug-shared.js'
import type { InboundClient } from '../../channels/egress/inbound.js'
import type { ProviderExecuteResult, ProviderOutput } from '../../providers/port.js'
import type { QixingHttpConfig } from '../../channels/qixing/http.js'
import {
  buildVideogenReverseSystemPrompt,
  buildVideogenReverseUserText,
  normalizeVideogenPromptDurations,
  videogenReverseSlotsFromRoles,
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
): Promise<ApimartHttpConfig & { inbound: InboundClient }> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart 通道未启用或缺少密钥')
  }
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    outbound: rt.outbound,
    inbound: rt.inbound,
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
      outbound: rt.outbound,
    }
  } catch {
    return null
  }
}

function asVideogenInput(ctx: GenerationPipelineContext): VideogenJobInput {
  return parseVideogenJobInput(ctx.input)
}

/**
 * Object keys aligned with `buildVideogenRefBinding` image order
 * (shoe → apparel → face → background).
 */
function videogenImageObjectKeys(input: VideogenJobInput): (string | null)[] {
  const smart = input.mode === 'smart'
  const includeApparel =
    smart ||
    input.mode === 'shoe_apparel' ||
    input.mode === 'shoe_apparel_face'
  const includeFace =
    smart || input.mode === 'shoe_face' || input.mode === 'shoe_apparel_face'

  const keys: (string | null)[] = []
  const push = (urls: string[] | undefined, objKeys?: (string | null)[]) => {
    const list = (urls ?? []).map((u) => u.trim()).filter(Boolean)
    for (let i = 0; i < list.length; i += 1) {
      const key = objKeys?.[i]
      keys.push(typeof key === 'string' && key.trim() ? key.trim() : null)
    }
  }

  push(input.shoeImageUrls, input.shoeImageObjectKeys)
  if (includeApparel) push(input.apparelImageUrls, input.apparelImageObjectKeys)
  if (includeFace) push(input.faceImageUrls, input.faceImageObjectKeys)
  if (smart) push(input.backgroundImageUrls, input.backgroundImageObjectKeys)
  return keys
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

async function persistVideo(params: {
  objects: GenerationPipelineContext['objects']
  inbound: InboundClient
  remoteUrl: string
  objectKey: string
}): Promise<ProviderOutput> {
  return withMediaIngest(async () => {
    const { body, mimeType } = await params.inbound.download(params.remoteUrl, {
      fallback: 'video',
    })
    const progressive = await maybeRewriteMp4Faststart(body, mimeType)
    const put = await params.objects.put({
      key: params.objectKey,
      body: progressive,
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
    await ctx.onEvent({ type: 'progress', progress: 5, message: '绑定素材' })

    const binding = buildVideogenRefBinding({
      mode: input.mode,
      shoeUrls: input.shoeImageUrls,
      apparelUrls: input.apparelImageUrls,
      faceUrls: input.faceImageUrls,
      backgroundUrls: input.backgroundImageUrls,
      videoUrls: [input.videoUrl],
    })

    const probePromise = probeHttpVideoDurationSec(input.videoUrl)

    await ctx.onEvent({
      type: 'progress',
      progress: 8,
      message: '解析模型',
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
      slots: videogenReverseSlotsFromRoles(binding.images.map((img) => img.role)),
      durationSec,
      slotLegend: binding.slotLegend,
    })
    const userText = buildVideogenReverseUserText({
      durationSec,
      userPrompt: input.userPrompt,
      partLabels: binding.userPartLabels,
    })

    await ctx.onEvent({
      type: 'progress',
      progress: 18,
      message: '读取参考视频',
    })
    await ctx.onEvent({
      type: 'progress',
      progress: 28,
      message: '反推提示词',
    })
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
      async (attempt, total) => {
        if (attempt <= 1) return
        await ctx.onEvent({
          type: 'progress',
          progress: Math.min(44, 28 + (attempt - 1) * 4),
          message: `反推重试 ${attempt}/${total}`,
        })
      },
    )
    await ctx.onEvent({
      type: 'progress',
      progress: 48,
      message: '提示词已写好',
    })

    const wan30 = isApimartWan30ModelKey(modelKey)
    const seedance25 = isApimartSeedance25ModelKey(modelKey)
    const maxRefImages =
      caps.maxReferenceImages ?? (wan30 ? 10 : seedance25 ? 30 : 8)
    const maxRefVideos =
      caps.maxReferenceVideos ?? (wan30 ? 5 : seedance25 ? 10 : 2)
    const maxRefVideoSec =
      caps.maxReferenceVideoDurationSec ??
      (wan30
        ? WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC
        : seedance25
          ? SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC
          : undefined)

    if (seedance25) {
      assertSeedance25ReferenceVideoDuration({
        referenceVideoSec: unclampedSec,
        maxReferenceVideoSec: maxRefVideoSec,
      })
    } else if (maxRefVideoSec != null) {
      assertWan30ReferenceDurationBudget({
        referenceVideoSec: unclampedSec,
        outputDurationSec: durationSec,
        maxReferenceVideoSec: maxRefVideoSec,
      })
    }

    // Prefer keeping the reference video when truncating images.
    const refVideos = binding.videos.slice(0, Math.max(1, maxRefVideos))
    const refImages = binding.images.slice(0, maxRefImages)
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

    const aspectForWire =
      input.aspect?.trim() || (wan30 || seedance25 ? 'adaptive' : undefined)
    const wire = resolveVideoWireParams(caps, {
      aspectRatio: aspectForWire,
      resolution: input.resolution,
      duration: durationSec,
      generateAudio:
        input.generateAudio != null
          ? input.generateAudio
          : reverse.generateAudio,
    })
    const generationPromptRaw = normalizeVideogenPromptDurations(
      reverse.prompt,
      durationSec,
    )
    let generationPrompt = generationPromptRaw
    if (wan30) {
      generationPrompt = toApimartWanReferencePrompt(generationPromptRaw)
    } else if (seedance25) {
      generationPrompt = toApimartSeedanceReferencePrompt({
        prompt: generationPromptRaw,
        mode: input.mode,
      })
    }

    const videoBody: Record<string, unknown> = {
      model: modelKey,
      prompt: generationPrompt,
    }

    // Seedance face slots must be asset:// (model library private-avatar).
    let seedanceImageUrls = refImages.map((i) => i.url)
    if (seedance25 && refImages.some((img) => img.role === 'face')) {
      if (!input.faceLibrarySlots || input.faceLibrarySlots.length < 1) {
        throw new Error('Seedance 换模特必须从模特库选择')
      }
      if (!ctx.db) {
        throw new Error('Seedance 人像认证缺少数据库上下文')
      }
      await ctx.onEvent({
        type: 'progress',
        progress: 50,
        message: '人像认证',
      })
      const faceAssetUrls: string[] = []
      for (const faceSlot of input.faceLibrarySlots) {
        const assetUrl = await ensureSeedanceAvatar({
          db: ctx.db,
          objects: ctx.objects,
          channels: ctx.channels,
          orgId: ctx.orgId,
          projectId: ctx.projectId,
          slotId: faceSlot.slotId,
        })
        faceAssetUrls.push(assetUrl)
      }
      let faceIdx = 0
      seedanceImageUrls = refImages.map((img) => {
        if (img.role !== 'face') return img.url
        const next = faceAssetUrls[faceIdx] ?? img.url
        faceIdx += 1
        return next
      })
      if (seedanceImageUrls.some((u, i) => refImages[i]?.role === 'face' && !u.startsWith('asset://'))) {
        throw new Error('Seedance 成片人脸位必须为 asset://（人像认证失败）')
      }
    }

    if (seedance25) {
      const objectKeys = videogenImageObjectKeys(input).slice(
        0,
        seedanceImageUrls.length,
      )
      let resizedCount = 0
      const clamped: string[] = []
      for (let i = 0; i < seedanceImageUrls.length; i += 1) {
        const src = seedanceImageUrls[i]!
        const label = refImages[i]?.token ?? `@图片${i + 1}`
        if (src.startsWith('asset://')) {
          clamped.push(src)
          continue
        }
        const result = await clampUpstreamReferenceImage({
          url: src,
          label,
          objectKey: objectKeys[i] ?? null,
          outputKey: `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/seedance-ref-${i + 1}.jpg`,
          objects: ctx.objects,
          inbound: apimart.inbound,
          maxEdge: SEEDANCE25_REF_IMAGE_MAX_EDGE,
        })
        if (result.resized) resizedCount += 1
        clamped.push(result.url)
      }
      seedanceImageUrls = clamped
      if (resizedCount > 0) {
        await ctx.onEvent({
          type: 'progress',
          progress: 52,
          message: `已等比缩小 ${resizedCount} 张超限参考图`,
        })
      }
    }

    if (wan30) {
      videoBody.generation_type = 'reference'
      videoBody.image_urls = refImages.map((i) => i.url)
      videoBody.video_urls = refVideos.map((v) => v.url)
    } else if (seedance25) {
      videoBody.omni_reference_task_type = 'reference'
      videoBody.image_urls = seedanceImageUrls
      videoBody.video_urls = refVideos.map((v) => v.url)
      videoBody.output_format = 'mp4'
    } else {
      videoBody.images = refImages.map((i) => ({
        url: i.url,
        role: 'reference_image',
      }))
      videoBody.videos = refVideos.map((v) => ({
        url: v.url,
        role: 'reference_video',
      }))
    }

    if (wire.size) {
      videoBody.size = wire.size
      videoBody.aspect_ratio = wire.size
    } else if (wire.aspectRatio) {
      videoBody.aspect_ratio = wire.aspectRatio
    }
    videoBody.duration = seedance25 ? wire.duration : durationSec
    if (wire.resolution) videoBody.resolution = wire.resolution
    if (typeof wire.generateAudio === 'boolean') {
      videoBody.generate_audio = wire.generateAudio
      videoBody.audio = wire.generateAudio
    }

    await ctx.onEvent({ type: 'progress', progress: 55, message: '生成中' })
    const created = await videoGenerations(apimart, videoBody)
    const { taskId, payload } = await awaitApimartTaskResult({
      cfg: apimart,
      created,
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
      inbound: apimart.inbound,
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
