/**
 * Single-turn Gemini-4 multimodal reverse for videogen.
 * APIMart chat (images + video_url) × retries, then Qixing generateContent once.
 */
import type { VideogenReverseResult } from '@vertexidea/shared'
import {
  chatCompletions as apimartChat,
  type ApimartHttpConfig,
} from '../channels/apimart/http.js'
import { extractAssistantText } from '../channels/debug-shared.js'
import {
  geminiGenerateContent,
  type QixingHttpConfig,
} from '../channels/qixing/http.js'
import {
  executionSignal,
  phaseTimeoutMs,
} from '../jobs/lifecycle/timeouts.js'
import type { VideogenMediaRef } from './videogen-ref-binding.js'
import { parseVideogenReverseResult } from './videogen-reverse-parse.js'

export const VIDEOGEN_REVERSE_MODEL = 'gemini-4-argon' as const
export const VIDEOGEN_REVERSE_TIMEOUT_MS = phaseTimeoutMs('reverse')

type Attempt =
  | { provider: 'apimart'; modelId: string }
  | { provider: 'qixing'; modelId: string }

const ATTEMPTS: readonly Attempt[] = [
  { provider: 'apimart', modelId: VIDEOGEN_REVERSE_MODEL },
  { provider: 'apimart', modelId: VIDEOGEN_REVERSE_MODEL },
  { provider: 'apimart', modelId: VIDEOGEN_REVERSE_MODEL },
  { provider: 'qixing', modelId: VIDEOGEN_REVERSE_MODEL },
]

export type VideogenUnderstandInput = {
  systemPrompt: string
  userText: string
  images: VideogenMediaRef[]
  videos: VideogenMediaRef[]
  apimart: ApimartHttpConfig
  qixing?: QixingHttpConfig | null
}

type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'video_url'; video_url: { url: string } }

function buildChatUserContent(
  userText: string,
  images: VideogenMediaRef[],
  videos: VideogenMediaRef[],
  labels: string[],
): ChatPart[] {
  const parts: ChatPart[] = []
  let labelIdx = 0
  for (const img of images) {
    const label = labels[labelIdx++] ?? img.token
    parts.push({ type: 'text', text: label })
    parts.push({ type: 'image_url', image_url: { url: img.url } })
  }
  for (const vid of videos) {
    const label = labels[labelIdx++] ?? vid.token
    parts.push({ type: 'text', text: label })
    parts.push({ type: 'video_url', video_url: { url: vid.url } })
  }
  parts.push({ type: 'text', text: userText })
  return parts
}

function buildGeminiParts(
  userText: string,
  images: VideogenMediaRef[],
  videos: VideogenMediaRef[],
  labels: string[],
): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = []
  let labelIdx = 0
  for (const img of images) {
    const label = labels[labelIdx++] ?? img.token
    parts.push({ text: label })
    parts.push({
      fileData: { fileUri: img.url, mimeType: 'image/jpeg' },
      file_data: { file_uri: img.url, mime_type: 'image/jpeg' },
    })
  }
  for (const vid of videos) {
    const label = labels[labelIdx++] ?? vid.token
    parts.push({ text: label })
    parts.push({
      fileData: { fileUri: vid.url, mimeType: 'video/mp4' },
      file_data: { file_uri: vid.url, mime_type: 'video/mp4' },
    })
  }
  parts.push({ text: userText })
  return parts
}

async function understandViaApimart(
  cfg: ApimartHttpConfig,
  modelId: string,
  input: VideogenUnderstandInput,
  labels: string[],
): Promise<string> {
  const { signal, clear } = executionSignal('reverse', VIDEOGEN_REVERSE_TIMEOUT_MS)
  try {
    const payload = await apimartChat(
      cfg,
      {
        model: modelId,
        stream: false,
        messages: [
          { role: 'system', content: input.systemPrompt },
          {
            role: 'user',
            content: buildChatUserContent(
              input.userText,
              input.images,
              input.videos,
              labels,
            ),
          },
        ],
        max_tokens: 8192,
      },
      { signal },
    )
    const text = extractAssistantText(payload)
    if (!text) throw new Error('APIMart Gemini 反推返回空内容')
    return text
  } finally {
    clear()
  }
}

async function understandViaQixing(
  cfg: QixingHttpConfig,
  modelId: string,
  input: VideogenUnderstandInput,
  labels: string[],
): Promise<string> {
  const instruction = { parts: [{ text: input.systemPrompt }] }
  const { signal, clear } = executionSignal('reverse', VIDEOGEN_REVERSE_TIMEOUT_MS)
  try {
    const payload = await geminiGenerateContent(
      cfg,
      modelId,
      {
        systemInstruction: instruction,
        system_instruction: instruction,
        contents: [
          {
            role: 'user',
            parts: buildGeminiParts(
              input.userText,
              input.images,
              input.videos,
              labels,
            ),
          },
        ],
        generationConfig: { responseModalities: ['TEXT'] },
      },
      { signal },
    )
    const text = extractAssistantText(payload)
    if (!text) throw new Error('奇星 Gemini 反推返回空内容')
    return text
  } finally {
    clear()
  }
}

export async function understandVideogenWithFallback(
  input: VideogenUnderstandInput,
  labels: string[],
  onAttempt?: (attempt: number, total: number) => Promise<void> | void,
): Promise<VideogenReverseResult & { modelId: string; provider: string }> {
  const errors: string[] = []
  for (let index = 0; index < ATTEMPTS.length; index += 1) {
    const attempt = ATTEMPTS[index]!
    await onAttempt?.(index + 1, ATTEMPTS.length)
    try {
      const raw =
        attempt.provider === 'apimart'
          ? await understandViaApimart(
              input.apimart,
              attempt.modelId,
              input,
              labels,
            )
          : await understandViaQixing(
              input.qixing ??
                (() => {
                  throw new Error('奇星通道未配置')
                })(),
              attempt.modelId,
              input,
              labels,
            )
      const parsed = parseVideogenReverseResult(raw)
      return {
        ...parsed,
        modelId: attempt.modelId,
        provider: attempt.provider,
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      errors.push(`${attempt.provider}/${attempt.modelId}: ${message}`)
    }
  }
  throw new Error(`视频反推失败：${errors.join(' | ')}`)
}
