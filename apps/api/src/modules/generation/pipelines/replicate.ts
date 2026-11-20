import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  EFFECT_STILL_SWAP_MODEL_KEY,
} from '@vertexidea/shared'
import { eq } from 'drizzle-orm'
import { replicaPackets } from '@vertexidea/db'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import type { ObjectStorePort } from '../../../infra/object-store.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import { extractMediaUrls } from '../../channels/debug-shared.js'
import {
  DEEPSEEK_IMAGE_URL_MAX_CHARS,
  recognizeDeepSeekImages,
} from '../../channels/deepseek/recognize.js'
import type { InboundClient } from '../../channels/egress/inbound.js'
import type { ProviderOutput } from '../../providers/port.js'
import { replicaPromptsForAsset } from '../prompts/replicate-shoe.js'
import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

const UPSTREAM_URL_TTL_SEC = 3600

type ReplicateMode = 'swap' | 'annotate' | 'recognize'

export const replicatePipeline: GenerationPipeline = {
  id: 'replicate',
  features: ['generate', 'recognize'],
  async execute(ctx) {
    const input = asRecord(ctx.input)
    const mode = readMode(input.mode)
    const sourceObjectKey = readString(input.sourceObjectKey)
    if (!sourceObjectKey) throw new Error('复刻任务缺少原图')
    const productObjectKeys = readStrings(input.productObjectKeys)
    const resolution = readResolution(input.resolution)
    const note = readString(input.note)

    await ctx.onEvent({ type: 'progress', progress: 8, message: '读取图片' })
    const sourceUrl = await signForModel(ctx.objects, sourceObjectKey)
    const productUrls: string[] = []
    for (const key of productObjectKeys) {
      if (productUrls.length >= EFFECT_STILL_MAX_INPUT_IMAGES - 1) break
      productUrls.push(await signForModel(ctx.objects, key))
    }
    const imageUrls = [sourceUrl, ...productUrls]

    if (mode === 'recognize') {
      await ctx.onEvent({ type: 'progress', progress: 30, message: '识字中' })
      const text = await recognizeDeepSeekImages(await deepseekCfg(ctx), {
        prompt:
          '读出这张商品详情图里的宣传文案。每条单独一行，只保留原文，不要解释。没有可读文案时只返回 NONE。',
        imageUrls: [sourceUrl],
      })
      await writeRecognition(ctx, text)
      await ctx.onEvent({ type: 'done', progress: 100, outputs: [] })
      return { outputs: [], providerRef: 'deepseek:recognize' }
    }

    await ctx.onEvent({ type: 'progress', progress: 20, message: '识别中' })
    const prompts = replicaPromptsForAsset({ colorNote: note })
    let editPrompt = note || '将图1中的鞋换成后续商品图中的同一款，保持人物姿态、裁切和背景。'
    let rear = false
    if (mode === 'swap' && imageUrls.length > 1) {
      try {
        const recognized = await recognizeDeepSeekImages(await deepseekCfg(ctx), {
          prompt: prompts.recognitionPrompt,
          imageUrls,
        })
        const parsed = splitRecognition(recognized)
        rear = parsed.rear
        if (parsed.body) editPrompt = parsed.body
      } catch (err) {
        console.info(
          JSON.stringify({
            event: 'replicate_recognition_fallback',
            jobId: ctx.jobId,
            message: err instanceof Error ? err.message : 'recognition failed',
          }),
        )
      }
    } else if (mode === 'annotate' && note) {
      editPrompt = note
    }

    const template = rear ? prompts.rearImagePromptTemplate : prompts.imagePromptTemplate
    const prompt =
      mode === 'annotate'
        ? `只编辑图1。${editPrompt}。没有要求改的鞋子、文字、人物和背景保持原样。只输出一张图片。`
        : template.split('{{EDIT_PROMPT}}').join(editPrompt).split('{{ON_IMAGE_COPY}}').join('NONE')

    await ctx.onEvent({ type: 'progress', progress: 40, message: '生成中' })
    const cfg = await apimartCfg(ctx)
    if (imageUrls.length > EFFECT_STILL_MAX_INPUT_IMAGES) {
      throw new Error(`参考图超过 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张`)
    }
    const created = await imageGenerations(cfg, {
      model: EFFECT_STILL_SWAP_MODEL_KEY,
      prompt,
      n: 1,
      size: 'auto',
      resolution,
      image_urls: imageUrls,
    })
    const { taskId, payload } = await awaitApimartTaskResult({
      cfg,
      created,
      onProgress: async (progress) => {
        await ctx.onEvent({
          type: 'progress',
          progress: Math.min(95, 40 + Math.round(progress * 0.5)),
        })
      },
    })
    const urls = extractMediaUrls(payload, 'image')
    const remoteUrl = urls[0]
    if (!remoteUrl) throw new Error(`复刻结果没有图片 · taskId=${taskId}`)
    const outId = newId('out')
    const output = await persistImage({
      objects: ctx.objects,
      inbound: cfg.inbound,
      remoteUrl,
      objectKey: `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`,
    })
    output.id = outId
    await ctx.onEvent({ type: 'done', progress: 100, outputs: [output] })
    return { outputs: [output], providerRef: `apimart:${taskId}` }
  },
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function readStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function readMode(value: unknown): ReplicateMode {
  if (value === 'annotate' || value === 'recognize') return value
  return 'swap'
}

function readResolution(value: unknown): '1K' | '2K' | '4K' {
  if (value === '1K' || value === '4K') return value
  return '2K'
}

async function signForModel(objects: ObjectStorePort, key: string): Promise<string> {
  const url = await objects.getSignedUrl(key, UPSTREAM_URL_TTL_SEC)
  if (!url.startsWith('data:') && url.length > DEEPSEEK_IMAGE_URL_MAX_CHARS) {
    throw new Error('图片签名地址过长，无法送给识别模型')
  }
  return url
}

async function deepseekCfg(ctx: GenerationPipelineContext) {
  const rt = await ctx.channels.resolveRuntime('deepseek')
  if (!rt?.enabled || !rt.apiKey) throw new Error('deepseek 通道未启用或缺少密钥')
  await ctx.channels.assertChannelLive('deepseek')
  return { baseUrl: rt.baseUrl, apiKey: rt.apiKey, outbound: rt.outbound }
}

async function apimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig & { inbound: InboundClient }> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) throw new Error('apimart 通道未启用或缺少密钥')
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

function splitRecognition(raw: string): { rear: boolean; body: string } {
  const text = raw.trim()
  if (!text || text === 'CANNOT_EDIT') {
    throw new Error('这张图无法可靠换鞋')
  }
  const lines = text.split(/\r?\n/)
  const head = lines[0]?.trim() ?? ''
  if (head.startsWith('VIEW=')) {
    return {
      rear: head.includes('rear'),
      body: lines.slice(1).join('\n').trim(),
    }
  }
  return { rear: false, body: text }
}

async function writeRecognition(ctx: GenerationPipelineContext, text: string): Promise<void> {
  const input = asRecord(ctx.input)
  const packetId = readString(input.packetId)
  const fileId = readString(input.fileId)
  if (!ctx.db || !packetId || !fileId) return
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && line !== 'NONE')
  const boxes = lines.map((line, index) => ({
    id: newId('box'),
    fileId,
    x: 0.08,
    y: Math.min(0.85, 0.08 + index * 0.08),
    w: 0.84,
    h: 0.06,
    text: line,
  }))
  await ctx.db
    .update(replicaPackets)
    .set({ imageText: boxes, updatedAt: new Date() })
    .where(eq(replicaPackets.id, packetId))
}

async function persistImage(params: {
  objects: ObjectStorePort
  inbound: InboundClient
  remoteUrl: string
  objectKey: string
}): Promise<ProviderOutput> {
  return withMediaIngest(async () => {
    const { body, mimeType } = await params.inbound.download(params.remoteUrl, {
      fallback: 'image',
    })
    const key = finalizeObjectKey(params.objectKey, mimeType, 'image')
    const put = await params.objects.put({ key, body, contentType: mimeType })
    let url = params.remoteUrl
    try {
      url = await params.objects.getSignedUrl(put.key)
    } catch {
      url = params.remoteUrl
    }
    return {
      id: newId('out'),
      kind: 'image',
      url,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType,
    }
  })
}
