import { DEEPSEEK_RECOGNITION_MODEL_KEY } from '@vertexidea/shared'
import { chatCompletions, type DeepseekHttpConfig } from './http.js'

/** Official Flash model — native multimodal (text + images). */
export const DEEPSEEK_RECOGNITION_MODEL = DEEPSEEK_RECOGNITION_MODEL_KEY

/**
 * deepseek-flash maximum output (Models & Pricing: 384K).
 * Requests use this ceiling instead of a smaller app cap.
 */
export const DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS = 384 * 1024

/** Recognition does not need max thinking — low keeps quality and cuts latency. */
export const DEEPSEEK_MAX_REASONING_EFFORT = 'low' as const

/** Per-request wall clock for one vision recognition attempt. */
export const DEEPSEEK_RECOGNITION_TIMEOUT_MS = 180_000

/** DeepSeek rejects external image URLs longer than this. */
export const DEEPSEEK_IMAGE_URL_MAX_CHARS = 8192

export type DeepSeekImageDetail = 'low' | 'high' | 'original' | 'auto'

export type DeepSeekRecognitionInput = {
  prompt: string
  imageUrls: string[]
}

export type DeepSeekContentPart =
  | { type: 'text'; text: string }
  | {
      type: 'image_url'
      image_url: { url: string; detail?: DeepSeekImageDetail }
    }

function buildUserContent(
  prompt: string,
  imageUrls: string[],
  detail: DeepSeekImageDetail,
): DeepSeekContentPart[] {
  return [
    { type: 'text', text: prompt },
    ...imageUrls.map((url) => ({
      type: 'image_url' as const,
      image_url: { url, detail },
    })),
  ]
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
 * Multimodal text recognition via DeepSeek Flash Chat Completions.
 * Secrets must come from channel runtime (`cfg`); never hardcode keys.
 */
export async function recognizeDeepSeekImages(
  cfg: DeepseekHttpConfig,
  input: DeepSeekRecognitionInput,
  opts: {
    model?: string
    detail?: DeepSeekImageDetail
    signal?: AbortSignal
  } = {},
): Promise<string> {
  const prompt = input.prompt.trim()
  if (!prompt || !input.imageUrls.length) {
    throw new Error('DeepSeek 识别缺少提示词或图片')
  }
  for (const url of input.imageUrls) {
    if (!url?.trim()) throw new Error('DeepSeek 识别图片地址为空')
    if (!url.startsWith('data:') && url.length > DEEPSEEK_IMAGE_URL_MAX_CHARS) {
      throw new Error(
        `DeepSeek 识别图片 URL 过长（>${DEEPSEEK_IMAGE_URL_MAX_CHARS}），请改用 data URL`,
      )
    }
  }

  const detail = opts.detail ?? 'original'
  const model = opts.model ?? DEEPSEEK_RECOGNITION_MODEL

  const payload = await chatCompletions(cfg, {
    model,
    messages: [
      {
        role: 'user',
        content: buildUserContent(prompt, input.imageUrls, detail),
      },
    ],
    max_tokens: DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS,
    reasoning_effort: DEEPSEEK_MAX_REASONING_EFFORT,
    thinking: { type: 'enabled' },
  })

  const content = contentFromResponse(payload)
  if (!content) {
    throw new Error('DeepSeek 识别结果为空')
  }

  console.info(
    JSON.stringify({
      event: 'deepseek_recognition_ok',
      model,
      images: input.imageUrls.length,
    }),
  )
  return content
}
