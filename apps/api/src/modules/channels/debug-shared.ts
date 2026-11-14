import type {
  AdminDebugChatMessage,
  AdminModelDebugRequest,
  AdminModelDebugResult,
  ChannelId,
  ModelModality,
} from '@vertexidea/shared'

const PREVIEW_MAX = 4096
const ASPECT_MAX = 32
const SIZE_MAX = 32

export type DebugCallInput = {
  modelKey: string
  modality: ModelModality
  capabilities: Record<string, unknown>
  /** Resolved single prompt (always non-empty after normalize). */
  prompt: string
  /** Normalized chat turns for text; at least one user turn. */
  messages: AdminDebugChatMessage[]
  timeoutMs: number
  /** Resolved from `aspectRatio` ?? `aspect`. */
  aspect?: string
  size?: string
  /** Resolution tier, e.g. `1K` / `2K` (from AdminModelDebugImageFields). */
  resolution?: string
  seed?: number
  duration?: number
  generateAudio?: boolean
  voice?: string
  format?: string
}

function sanitizeShortString(
  raw: unknown,
  max: number,
): string | undefined {
  if (typeof raw !== 'string') return undefined
  const t = raw.trim()
  if (!t || t.length > max) return undefined
  return t
}

function sanitizeDuration(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const n = Math.floor(raw)
  // -1 = model-chosen duration (APIMart Seedance/Wan when durationAuto).
  if (n === -1) return -1
  if (n < 1 || n > 600) return undefined
  return n
}

function sanitizeSeed(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const n = Math.trunc(raw)
  if (n < 0 || n > 2_147_483_647) return undefined
  return n
}

function sanitizeMessages(
  raw: unknown,
): AdminDebugChatMessage[] {
  if (!Array.isArray(raw)) return []
  const out: AdminDebugChatMessage[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const content =
      typeof o.content === 'string' ? o.content.trim() : ''
    if (!content) continue
    const roleRaw = o.role
    const role: AdminDebugChatMessage['role'] =
      roleRaw === 'system' || roleRaw === 'assistant' ? roleRaw : 'user'
    out.push({ role, content })
    if (out.length >= 64) break
  }
  return out
}

/**
 * Normalize admin debug body → channel DebugCallInput fields
 * (prompt + messages always populated).
 */
export function normalizeDebugBody(
  modality: ModelModality,
  body: AdminModelDebugRequest = {},
): Pick<
  DebugCallInput,
  | 'prompt'
  | 'messages'
  | 'timeoutMs'
  | 'aspect'
  | 'size'
  | 'resolution'
  | 'seed'
  | 'duration'
  | 'generateAudio'
  | 'voice'
  | 'format'
> {
  const messages = sanitizeMessages(body.messages)
  const promptFromBody =
    typeof body.prompt === 'string' && body.prompt.trim()
      ? body.prompt.trim()
      : ''
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')
  const prompt =
    promptFromBody ||
    lastUser?.content ||
    defaultDebugPrompt(modality)
  const normalizedMessages: AdminDebugChatMessage[] =
    messages.length > 0 ? messages : [{ role: 'user', content: prompt }]

  return {
    prompt,
    messages: normalizedMessages,
    timeoutMs: clampTimeoutMs(body.timeoutMs, modality),
    aspect:
      sanitizeShortString(body.aspectRatio, ASPECT_MAX) ??
      sanitizeShortString(body.aspect, ASPECT_MAX),
    size: sanitizeShortString(body.size, SIZE_MAX),
    resolution: sanitizeShortString(body.resolution, SIZE_MAX),
    seed: sanitizeSeed(body.seed),
    duration: sanitizeDuration(body.duration),
    generateAudio:
      typeof body.generateAudio === 'boolean' ? body.generateAudio : undefined,
    voice: sanitizeShortString(body.voice, ASPECT_MAX),
    format: sanitizeShortString(body.format, SIZE_MAX),
  }
}

/**
 * Async modalities (image/video) need a long poll window; text/audio stay short.
 * Video: 20 min · Image: 5 min (APIMart Wan/Seedance / Nano Banana often exceed
 * the old 2–3 min ceilings).
 */
export function clampTimeoutMs(
  raw: number | undefined,
  modality?: ModelModality,
): number {
  const fallback =
    modality === 'video'
      ? 1_200_000
      : modality === 'image'
        ? 300_000
        : 25_000
  const max =
    modality === 'video'
      ? 1_200_000
      : modality === 'image'
        ? 300_000
        : 60_000
  const n =
    typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : fallback
  return Math.min(max, Math.max(5_000, n))
}

export function defaultDebugPrompt(modality: ModelModality): string {
  if (modality === 'text') return '用一句话回复：调试探测成功'
  if (modality === 'image') return 'a simple red circle on white background'
  if (modality === 'video') return 'a short clip of calm ocean waves'
  return 'short audio tone test'
}

export function truncatePreview(value: unknown): string {
  let text: string
  if (typeof value === 'string') text = value
  else {
    try {
      text = JSON.stringify(value, null, 2)
    } catch {
      text = String(value)
    }
  }
  if (text.length <= PREVIEW_MAX) return text
  return `${text.slice(0, PREVIEW_MAX)}\n…(truncated)`
}

export function extractTaskId(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const o = payload as Record<string, unknown>
  // APIMart submit: `{ data: [{ task_id }] }`; poll/other: `{ data: { id } }`.
  const rows: Record<string, unknown>[] = [o]
  if (o.data && typeof o.data === 'object') {
    if (Array.isArray(o.data)) {
      for (const item of o.data) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          rows.unshift(item as Record<string, unknown>)
        }
      }
    } else {
      rows.unshift(o.data as Record<string, unknown>)
    }
  }
  for (const row of rows) {
    for (const key of ['task_id', 'taskId', 'job_id', 'jobId', 'id']) {
      const v = row[key]
      if (typeof v === 'string' && v.trim()) return v.trim()
    }
  }
  return undefined
}

function looksLikeHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function looksLikeImageCandidate(value: string, keyHint: string): boolean {
  if (value.startsWith('data:image/')) return true
  if (/^(b64_json|b64|base64)$/i.test(keyHint) && value.length > 64) return true
  if (!looksLikeHttpUrl(value)) return false
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(value)) return true
  return /url|image|uri|src|result|output|content/i.test(keyHint)
}

function looksLikeVideoCandidate(value: string, keyHint: string): boolean {
  if (!looksLikeHttpUrl(value)) return false
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(value)) return true
  if (/\/video|\/videos|\/media|\/content|\/result/i.test(value)) return true
  return /url|video|uri|src|result|output|content/i.test(keyHint)
}

function collectMediaUrls(
  value: unknown,
  into: Set<string>,
  kind: 'image' | 'video',
  keyHint = '',
): void {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return
    if (kind === 'image') {
      if (/^(b64_json|b64|base64)$/i.test(keyHint) && trimmed.length > 64) {
        into.add(
          trimmed.startsWith('data:')
            ? trimmed
            : `data:image/png;base64,${trimmed}`,
        )
        return
      }
      if (looksLikeImageCandidate(trimmed, keyHint)) into.add(trimmed)
      return
    }
    if (looksLikeVideoCandidate(trimmed, keyHint)) into.add(trimmed)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectMediaUrls(item, into, kind, keyHint)
    return
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectMediaUrls(v, into, kind, k)
    }
  }
}

/**
 * Pull image/video URL (or data-URI) candidates from upstream task JSON.
 * Shared by admin debug preview and job adapter persist.
 */
export function extractMediaUrls(
  payload: unknown,
  kind: 'image' | 'video',
): string[] {
  const found = new Set<string>()
  collectMediaUrls(payload, found, kind)
  return [...found]
}

/** Pull assistant text from OpenAI-style or Gemini generateContent payloads. */
export function extractAssistantText(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const o = payload as Record<string, unknown>

  const choices = o.choices
  if (Array.isArray(choices) && choices[0] && typeof choices[0] === 'object') {
    const choice = choices[0] as Record<string, unknown>
    const message = choice.message
    if (message && typeof message === 'object') {
      const content = (message as Record<string, unknown>).content
      if (typeof content === 'string' && content.trim()) return content.trim()
    }
    const text = choice.text
    if (typeof text === 'string' && text.trim()) return text.trim()
  }

  const candidates = o.candidates
  if (
    Array.isArray(candidates) &&
    candidates[0] &&
    typeof candidates[0] === 'object'
  ) {
    const content = (candidates[0] as Record<string, unknown>).content
    if (content && typeof content === 'object') {
      const parts = (content as Record<string, unknown>).parts
      if (Array.isArray(parts)) {
        const texts = parts
          .map((p) =>
            p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string'
              ? (p as { text: string }).text
              : '',
          )
          .filter(Boolean)
        const joined = texts.join('').trim()
        if (joined) return joined
      }
    }
  }

  return undefined
}

/** Token budget: short for single-turn probe, larger for multi-turn smoke. */
export function debugChatMaxTokens(messages: AdminDebugChatMessage[]): number {
  return messages.length > 1 ? 512 : 64
}

export function makeDebugResult(params: {
  ok: boolean
  startedAt: number
  channelId: ChannelId
  modelKey: string
  modality: ModelModality
  summary: string
  payload?: unknown
  upstreamStatus?: number
  taskId?: string
  assistantText?: string
}): AdminModelDebugResult {
  const fromPayload =
    params.assistantText ??
    (params.payload !== undefined
      ? extractAssistantText(params.payload)
      : undefined)
  return {
    ok: params.ok,
    latencyMs: Math.max(0, Date.now() - params.startedAt),
    channelId: params.channelId,
    modelKey: params.modelKey,
    modality: params.modality,
    summary: params.summary,
    responsePreview: truncatePreview(params.payload ?? params.summary),
    assistantText: fromPayload,
    upstreamStatus: params.upstreamStatus,
    taskId: params.taskId,
  }
}

export async function withTimeout<T>(
  ms: number,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    return await work(ctrl.signal)
  } finally {
    clearTimeout(timer)
  }
}
