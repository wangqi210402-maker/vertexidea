import {
  CREATIVE_OUTPUT_COUNT_MAX,
  assertCreativeInputImageBudget,
  assertCreativeVideogenImageBudget,
  collectCreativeRefImageUrls,
  collectCreativeVideogenRefImageUrls,
  creativeRefMax,
  creativeVideogenRefMax,
  isApimartSeedance25ModelKey,
  isApimartWan30ModelKey,
  parseImageCapabilities,
  parseVideoCapabilities,
  resolveImageWireParams,
  resolveVideoWireParams,
  toApimartWanReferencePrompt,
  type ModelModality,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import type { ObjectStorePort } from '../../../infra/object-store.js'
import { maybeRewriteMp4Faststart } from '../../../infra/video-progressive.js'
import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderOutput,
  ProviderPort,
} from '../../providers/port.js'
import { clampTimeoutMs, extractMediaUrls } from '../debug-shared.js'
import { fetchViaProxy, mapProxyBodyError } from '../egress/proxy-fetch.js'
import type { ChannelRuntimeResolver } from '../types.js'
import { apimartHealth } from './health.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  videoGenerations,
  type ApimartHttpConfig,
} from './http.js'

export type ApimartExecuteModel = {
  modelId: string
  modelKey: string
  modality: ModelModality
  capabilities: Record<string, unknown>
}

export type ApimartAdapterDeps = {
  objects: ObjectStorePort
  resolveModel: (opts: {
    modelId?: string
    modelKey?: string
  }) => Promise<ApimartExecuteModel>
}

type JobInputBag = {
  modelId?: string
  modelKey?: string
  prompt?: string
  aspect?: string
  aspectRatio?: string
  resolution?: string
  size?: string
  seed?: number
  count?: number
  duration?: number
  durationSec?: number
  generateAudio?: boolean
  referenceImages?: Array<{ url?: string; role?: string }>
  referenceVideos?: Array<{ url?: string; role?: string }>
  images?: Array<{ url?: string; role?: string }>
  videos?: Array<{ url?: string; role?: string }>
}

function asMediaRefs(
  raw: unknown,
  fallbackRole: string,
): Array<{ url: string; role: string }> {
  if (!Array.isArray(raw)) return []
  const out: Array<{ url: string; role: string }> = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const url = (item as { url?: unknown }).url
    if (typeof url !== 'string' || !url.trim()) continue
    const roleRaw = (item as { role?: unknown }).role
    out.push({
      url: url.trim(),
      role: typeof roleRaw === 'string' && roleRaw.trim() ? roleRaw.trim() : fallbackRole,
    })
  }
  return out
}

function asPrompt(input: JobInputBag): string {
  const p = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  if (!p) throw new Error('缺少 prompt')
  return p
}

function asFiniteInt(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  return Math.trunc(raw)
}

async function downloadMedia(
  remoteUrl: string,
  proxyUrl: string | null,
  kind: 'image' | 'video',
): Promise<{ body: Buffer; mimeType: string }> {
  if (remoteUrl.startsWith('data:')) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(remoteUrl)
    if (!match) throw new Error('无效 data URI')
    const mimeType = match[1]?.trim() || (kind === 'video' ? 'video/mp4' : 'image/png')
    const isB64 = Boolean(match[2])
    const data = match[3] ?? ''
    const body = isB64
      ? Buffer.from(data, 'base64')
      : Buffer.from(decodeURIComponent(data), 'utf8')
    return { body, mimeType }
  }

  const res = await fetchViaProxy(remoteUrl, { method: 'GET' }, proxyUrl)
  if (!res.ok) {
    throw new Error(`下载上游媒体失败 (${res.status})`)
  }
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
      : kind === 'video'
        ? 'video/mp4'
        : 'image/png'
  return { body: Buffer.from(ab), mimeType }
}

async function persistMedia(params: {
  objects: ObjectStorePort
  proxyUrl: string | null
  remoteUrl: string
  objectKey: string
  kind: 'image' | 'video'
}): Promise<ProviderOutput> {
  return withMediaIngest(async () => {
    const { objects, proxyUrl, remoteUrl, objectKey, kind } = params
    const { body, mimeType } = await downloadMedia(remoteUrl, proxyUrl, kind)
    const key = finalizeObjectKey(objectKey, mimeType, kind)
    const putBody =
      kind === 'video'
        ? await maybeRewriteMp4Faststart(body, mimeType)
        : body
    const put = await objects.put({
      key,
      body: putBody,
      contentType: mimeType,
    })
    let url = remoteUrl
    try {
      const signed = await objects.getSignedUrl(key)
      // MemoryObjectStore yields data: URLs that are process-local and can
      // bloat job_outputs for video — keep upstream http(s) for display.
      if (!(signed.startsWith('data:') && remoteUrl.startsWith('http'))) {
        url = signed
      }
    } catch {
      url = remoteUrl
    }
    return {
      id: newId('out'),
      kind,
      url,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType,
      meta: { sourceUrl: remoteUrl.startsWith('http') ? remoteUrl : undefined },
    }
  })
}

/**
 * APIMart adapter — health + live image/video execute (Phase A).
 * Text stays stubbed; qixing/deepseek remain gated.
 */
export function createApimartAdapter(
  resolve: ChannelRuntimeResolver,
  deps: ApimartAdapterDeps,
): ProviderPort {
  return {
    key: 'apimart',
    async health() {
      const rt = await resolve()
      if (!rt?.enabled) return { ok: false, detail: 'Channel disabled' }
      const cfg: ApimartHttpConfig | null = rt.apiKey
        ? {
            baseUrl: rt.baseUrl,
            apiKey: rt.apiKey,
            proxyUrl: rt.proxyUrl,
          }
        : null
      return apimartHealth(cfg)
    },
    async execute(ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
      const rt = await resolve()
      if (!rt?.enabled || !rt.apiKey) {
        throw new Error('apimart 通道未启用或缺少密钥')
      }
      const cfg: ApimartHttpConfig = {
        baseUrl: rt.baseUrl,
        apiKey: rt.apiKey,
        proxyUrl: rt.proxyUrl,
      }

      const input = (ctx.input ?? {}) as JobInputBag
      const model = await deps.resolveModel({
        modelId: input.modelId,
        modelKey: input.modelKey,
      })

      const modality: ModelModality =
        model.modality === 'image' || model.modality === 'video'
          ? model.modality
          : ctx.module === 'videogen'
            ? 'video'
            : ctx.module === 'imagegen'
              ? 'image'
              : model.modality

      if (modality !== 'image' && modality !== 'video') {
        throw new Error(
          `apimart live execute not enabled for modality=${modality}`,
        )
      }

      const prompt = asPrompt(input)
      await ctx.onEvent({ type: 'progress', progress: 5, message: '提交中' })

      if (modality === 'image') {
        const caps = parseImageCapabilities(model.capabilities)
        const wire = resolveImageWireParams(caps, {
          aspectRatio: input.aspectRatio ?? input.aspect,
          resolution: input.resolution,
          size: input.size,
        })
        // Creative allows 1–CREATIVE_OUTPUT_COUNT_MAX; other image paths stay at 1
        // unless create already stamped a higher clamped count.
        const nRaw = asFiniteInt(input.count)
        const n =
          nRaw != null && nRaw >= 1
            ? Math.min(nRaw, CREATIVE_OUTPUT_COUNT_MAX)
            : 1
        const refUrls = collectCreativeRefImageUrls(
          input as Record<string, unknown>,
        )
        const maxRefs = creativeRefMax(caps)
        assertCreativeInputImageBudget(refUrls, maxRefs)
        const imageBody: Record<string, unknown> = {
          model: model.modelKey,
          prompt,
          n,
        }
        if (wire.size) imageBody.size = wire.size
        if (wire.resolution) imageBody.resolution = wire.resolution
        const seed = asFiniteInt(input.seed)
        if (caps.seed && seed != null && seed >= 0) imageBody.seed = seed
        if (refUrls.length > 0) imageBody.image_urls = refUrls

        const created = await imageGenerations(cfg, imageBody)
        await ctx.onEvent({
          type: 'progress',
          progress: 10,
          message: '轮询中',
        })
        const { taskId, payload } = await awaitApimartTaskResult({
          cfg,
          created,
          timeoutMs: clampTimeoutMs(undefined, 'image'),
          onProgress: async (progress) => {
            await ctx.onEvent({ type: 'progress', progress })
          },
        })

        const urls = extractMediaUrls(payload, 'image').slice(0, n)
        if (urls.length === 0) {
          throw new Error(`APIMart 图片任务完成但无可用 URL · taskId=${taskId}`)
        }
        const outputs: ProviderOutput[] = []
        for (let i = 0; i < urls.length; i++) {
          const outId = newId('out')
          const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`
          const output = await persistMedia({
            objects: deps.objects,
            proxyUrl: cfg.proxyUrl ?? null,
            remoteUrl: urls[i]!,
            objectKey,
            kind: 'image',
          })
          output.id = outId
          outputs.push(output)
        }
        await ctx.onEvent({ type: 'done', progress: 100, outputs })
        return { outputs, providerRef: `apimart:${taskId}` }
      }

      // video
      const caps = parseVideoCapabilities(model.capabilities)
      const durationRaw =
        asFiniteInt(input.duration) ?? asFiniteInt(input.durationSec)
      const wire = resolveVideoWireParams(caps, {
        aspectRatio: input.aspectRatio ?? input.aspect,
        resolution: input.resolution,
        duration: durationRaw,
        generateAudio:
          typeof input.generateAudio === 'boolean'
            ? input.generateAudio
            : undefined,
      })
      const wan30 = isApimartWan30ModelKey(model.modelKey)
      const seedance25 = isApimartSeedance25ModelKey(model.modelKey)
      const videoBody: Record<string, unknown> = {
        model: model.modelKey,
        prompt: wan30 ? toApimartWanReferencePrompt(prompt) : prompt,
      }
      if (seedance25) {
        videoBody.size = 'adaptive'
        videoBody.aspect_ratio = 'adaptive'
        videoBody.duration = -1
      } else {
        if (wire.size) {
          videoBody.size = wire.size
          videoBody.aspect_ratio = wire.size
        } else if (wire.aspectRatio) {
          videoBody.aspect_ratio = wire.aspectRatio
        }
        if (wire.duration != null) videoBody.duration = wire.duration
      }
      if (wire.resolution) videoBody.resolution = wire.resolution
      if (typeof wire.generateAudio === 'boolean') {
        videoBody.generate_audio = wire.generateAudio
        videoBody.audio = wire.generateAudio
      }

      const creativeRefUrls = collectCreativeVideogenRefImageUrls(
        input as Record<string, unknown>,
      )
      const maxVideoRefs = creativeVideogenRefMax(caps)
      assertCreativeVideogenImageBudget(creativeRefUrls, maxVideoRefs)
      const refImages = [
        ...asMediaRefs(input.referenceImages, 'reference_image'),
        ...asMediaRefs(input.images, 'reference_image'),
        ...creativeRefUrls.map((url) => ({
          url,
          role: 'reference_image',
        })),
      ]
      const refVideos = [
        ...asMediaRefs(input.referenceVideos, 'reference_video'),
        ...asMediaRefs(input.videos, 'reference_video'),
      ]
      if (wan30) {
        if (refImages.length > 0 || refVideos.length > 0) {
          videoBody.generation_type = 'reference'
        }
        if (refImages.length > 0) {
          videoBody.image_urls = refImages.map((r) => r.url)
        }
        if (refVideos.length > 0) {
          videoBody.video_urls = refVideos.map((r) => r.url)
        }
      } else if (seedance25) {
        if (refVideos.length > 0) {
          videoBody.omni_reference_task_type = 'edit'
        }
        if (refImages.length > 0) {
          videoBody.image_urls = refImages.map((r) => r.url)
        }
        if (refVideos.length > 0) {
          videoBody.video_urls = refVideos.map((r) => r.url)
        }
      } else {
        if (refImages.length > 0) videoBody.images = refImages
        if (refVideos.length > 0) videoBody.videos = refVideos
      }

      const created = await videoGenerations(cfg, videoBody)
      await ctx.onEvent({ type: 'progress', progress: 10, message: '轮询中' })
      const { taskId, payload } = await awaitApimartTaskResult({
        cfg,
        created,
        timeoutMs: clampTimeoutMs(undefined, 'video'),
        onProgress: async (progress) => {
          await ctx.onEvent({ type: 'progress', progress })
        },
      })

      const urls = extractMediaUrls(payload, 'video')
      if (urls.length === 0) {
        throw new Error(`APIMart 视频任务完成但无可用 URL · taskId=${taskId}`)
      }
      const outId = newId('out')
      const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}.mp4`
      const output = await persistMedia({
        objects: deps.objects,
        proxyUrl: cfg.proxyUrl ?? null,
        remoteUrl: urls[0]!,
        objectKey,
        kind: 'video',
      })
      output.id = outId
      if (wire.duration != null && wire.duration > 0) {
        output.durationMs = wire.duration * 1000
      }
      await ctx.onEvent({ type: 'done', progress: 100, outputs: [output] })
      return { outputs: [output], providerRef: `apimart:${taskId}` }
    },
  }
}
