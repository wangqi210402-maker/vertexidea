import { DEEPSEEK_RECOGNITION_MODEL_KEY } from '@vertexidea/shared'
import { chatCompletions, type DeepseekHttpConfig } from './http.js'

/** Official Flash model — native multimodal (text + images). */
export const DEEPSEEK_RECOGNITION_MODEL = DEEPSEEK_RECOGNITION_MODEL_KEY

/**
 * Absolute model ceiling (Models & Pricing: 384K). Keep for reference /
 * rare long writers — joint recognition must not request this.
 */
export const DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS = 384 * 1024

/**
 * Joint / shoe recognition only needs a short Chinese edit prompt
 * (≤500 chars). A huge max_tokens invites slow long-tail decoding.
 */
export const DEEPSEEK_RECOGNITION_MAX_TOKENS = 4096

/**
 * @deprecated Prefer omitting thinking for recognition. Kept so debug
 * callers can still opt into max effort explicitly.
 */
export const DEEPSEEK_MAX_REASONING_EFFORT = 'max' as const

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

export type DeepSeekRecognitionRequestBody = {
  model: string
  messages: Array<{ role: 'user'; content: DeepSeekContentPart[] }>
  max_tokens: number
  thinking: { type: 'disabled' | 'enabled' }
  reasoning_effort?: 'max' | 'high' | 'medium' | 'low'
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
 * Build the chat body for vision recognition.
 * Default: no thinking, high (not original) detail, capped output —
 * production effectgen was spending ~60s median on thinking:max + original.
 */
export function buildDeepSeekRecognitionBody(
  input: DeepSeekRecognitionInput,
  opts: {
    model?: string
    detail?: DeepSeekImageDetail
    maxTokens?: number
    /** Opt into slow thinking path (admin/debug only). */
    thinking?: boolean
    reasoningEffort?: 'max' | 'high' | 'medium' | 'low'
  } = {},
): DeepSeekRecognitionRequestBody {
  const prompt = input.prompt.trim()
  const detail = opts.detail ?? 'high'
  const model = opts.model ?? DEEPSEEK_RECOGNITION_MODEL
  const maxTokens = Math.min(
    Math.max(256, opts.maxTokens ?? DEEPSEEK_RECOGNITION_MAX_TOKENS),
    DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS,
  )
  const thinkingOn = opts.thinking === true
  const body: DeepSeekRecognitionRequestBody = {
    model,
    messages: [
      {
        role: 'user',
        content: buildUserContent(prompt, input.imageUrls, detail),
      },
    ],
    max_tokens: maxTokens,
    thinking: { type: thinkingOn ? 'enabled' : 'disabled' },
  }
  if (thinkingOn) {
    body.reasoning_effort = opts.reasoningEffort ?? DEEPSEEK_MAX_REASONING_EFFORT
  }
  return body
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
    maxTokens?: number
    thinking?: boolean
    reasoningEffort?: 'max' | 'high' | 'medium' | 'low'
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

  const body = buildDeepSeekRecognitionBody(input, opts)
  const started = Date.now()
  const payload = await chatCompletions(cfg, body)

  const content = contentFromResponse(payload)
  if (!content) {
    throw new Error('DeepSeek 识别结果为空')
  }

  console.info(
    JSON.stringify({
      event: 'deepseek_recognition_ok',
      model: body.model,
      images: input.imageUrls.length,
      detail: opts.detail ?? 'high',
      thinking: body.thinking.type,
      maxTokens: body.max_tokens,
      elapsedMs: Date.now() - started,
      contentChars: content.length,
    }),
  )
  return content
}
