import { claimUpstreamSubmit } from '../../../infra/upstream-claim.js'
import { extractTaskId } from '../debug-shared.js'
import type { OutboundClient } from '../egress/outbound.js'
import { upstreamErrorDetail } from '../upstream-error.js'

export type ApimartHttpConfig = {
  baseUrl: string
  apiKey: string
  outbound: OutboundClient
}

async function apimartFetch(
  cfg: ApimartHttpConfig,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const base = cfg.baseUrl.replace(/\/$/, '')
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`
  return cfg.outbound.fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
}

async function apimartHttpError(res: Response, what: string): Promise<Error> {
  let detail: string | null = null
  try {
    detail = upstreamErrorDetail(await res.text())
  } catch {
    detail = null
  }
  return new Error(detail ?? `apimart ${what} ${res.status}`)
}

/** OpenAI-style chat — Shore-aligned path. */
export async function chatCompletions(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
): Promise<unknown> {
  const chatBody = { ...body, stream: false }
  await claimUpstreamSubmit({ path: '/v1/chat/completions', body: chatBody })
  // APIMart defaults to SSE (`data: {...}`) unless stream is forced off;
  // callers expect a single JSON object via res.json().
  const res = await apimartFetch(cfg, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(chatBody),
    signal: opts?.signal,
  })
  if (!res.ok) throw await apimartHttpError(res, 'chat')
  return res.json()
}

/** Image generations — Shore-aligned path. */
export async function imageGenerations(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/v1/images/generations', body })
  const res = await apimartFetch(cfg, '/v1/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await apimartHttpError(res, 'images')
  return res.json()
}

/** Video generations (Wan / Seedance) — Shore-aligned path. */
export async function videoGenerations(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/v1/videos/generations', body })
  const res = await apimartFetch(cfg, '/v1/videos/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await apimartHttpError(res, 'videos')
  return res.json()
}

export async function getTask(
  cfg: ApimartHttpConfig,
  taskId: string,
): Promise<unknown> {
  const res = await apimartFetch(
    cfg,
    `/v1/tasks/${encodeURIComponent(taskId)}?language=zh`,
  )
  if (!res.ok) throw await apimartHttpError(res, 'task')
  return res.json()
}

/** Shore-aligned task lifecycle for `GET /v1/tasks/{id}`. */
export type ApimartTaskClass =
  | { kind: 'pending'; status: string }
  | { kind: 'completed'; status: string }
  | { kind: 'failed'; status: string; message: string }

function apimartTaskRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null
  const data = (payload as { data?: unknown }).data
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>
  }
  // Submit ack may wrap a one-element array; treat first row as the record.
  if (Array.isArray(data) && data[0] && typeof data[0] === 'object') {
    return data[0] as Record<string, unknown>
  }
  return payload as Record<string, unknown>
}

function apimartErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== 'object') return fallback
  const top = (data as { error?: unknown }).error
  if (top && typeof top === 'object') {
    const msg = (top as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  const nested = (data as { data?: { error?: unknown } }).data?.error
  if (nested && typeof nested === 'object') {
    const msg = (nested as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg.trim()
  }
  const record = apimartTaskRecord(data)
  const recordMsg = record?.message
  if (typeof recordMsg === 'string' && recordMsg.trim()) return recordMsg.trim()
  return fallback
}

/**
 * Classify APIMart task JSON — same status vocabulary as Shore
 * (`submitted` | `pending` | `processing` | `completed` | `success` | `failed` | `cancelled`).
 */
export function classifyApimartTask(payload: unknown): ApimartTaskClass {
  const record = apimartTaskRecord(payload)
  const status = String(record?.status ?? '')
    .trim()
    .toLowerCase()
  if (
    status === 'submitted' ||
    status === 'pending' ||
    status === 'processing'
  ) {
    return { kind: 'pending', status: status || 'pending' }
  }
  if (status === 'failed' || status === 'cancelled' || status === 'error') {
    return {
      kind: 'failed',
      status: status || 'failed',
      message: apimartErrorMessage(
        payload,
        status === 'cancelled' ? 'APIMart 任务已取消' : 'APIMart 任务失败',
      ),
    }
  }
  if (status === 'completed' || status === 'success' || status === 'succeed') {
    return { kind: 'completed', status }
  }
  // Unknown status — keep polling until the task finishes.
  return { kind: 'pending', status: status || 'unknown' }
}

/** 1s keeps completion lag low; 3s was adding noticeable dead time after upstream finished. */
const DEFAULT_POLL_INTERVAL_MS = 1_000

export type PollApimartTaskOptions = {
  intervalMs?: number
  /** Fired after each poll (pending / terminal). */
  onPoll?: (info: {
    classification: ApimartTaskClass
    elapsedMs: number
    attempt: number
  }) => void | Promise<void>
}

/**
 * Poll `getTask` until completed / failed / deadline.
 * Reuses the same `/v1/tasks/{id}` path as Shore image/video providers.
 */
export async function pollApimartTask(
  cfg: ApimartHttpConfig,
  taskId: string,
  deadlineMs: number,
  opts: PollApimartTaskOptions | number = DEFAULT_POLL_INTERVAL_MS,
): Promise<{
  payload: unknown
  timedOut: boolean
  classification: ApimartTaskClass
}> {
  const options: PollApimartTaskOptions =
    typeof opts === 'number' ? { intervalMs: opts } : opts
  const intervalMs = options.intervalMs ?? DEFAULT_POLL_INTERVAL_MS
  const startedAt = Date.now()
  let last: unknown = { id: taskId }
  let classification: ApimartTaskClass = {
    kind: 'pending',
    status: 'submitted',
  }
  let attempt = 0
  while (Date.now() < deadlineMs) {
    attempt += 1
    last = await getTask(cfg, taskId)
    classification = classifyApimartTask(last)
    await options.onPoll?.({
      classification,
      elapsedMs: Date.now() - startedAt,
      attempt,
    })
    if (classification.kind === 'completed' || classification.kind === 'failed') {
      return { payload: last, timedOut: false, classification }
    }
    const remaining = deadlineMs - Date.now()
    if (remaining <= 0) break
    await new Promise((r) =>
      setTimeout(r, Math.min(intervalMs, Math.max(200, remaining))),
    )
  }
  return {
    payload: last,
    timedOut: true,
    classification: classifyApimartTask(last),
  }
}

/**
 * Shared submit-ack → poll path.
 * Job callers omit `timeoutMs` and wait until upstream finishes or fails.
 * Admin debug may still pass a finite deadline.
 * A failed task throws the upstream message.
 */
export async function awaitApimartTaskResult(params: {
  cfg: ApimartHttpConfig
  created: unknown
  timeoutMs?: number
  startedAt?: number
  onProgress?: (progress: number) => void | Promise<void>
}): Promise<{ taskId: string; payload: unknown }> {
  const { cfg, created, timeoutMs, onProgress } = params
  const startedAt = params.startedAt ?? Date.now()
  const taskId = extractTaskId(created)
  if (!taskId) {
    throw new Error('APIMart 提交成功但未返回 taskId')
  }

  const bounded =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
  const budget = bounded ? timeoutMs : 0
  const deadline = bounded ? startedAt + budget : Number.POSITIVE_INFINITY
  const polled = await pollApimartTask(cfg, taskId, deadline, {
    onPoll: async ({ elapsedMs, classification }) => {
      if (!onProgress) return
      if (classification.kind === 'completed') {
        await onProgress(90)
        return
      }
      if (classification.kind === 'failed') return
      const ratio = bounded
        ? Math.min(1, Math.max(0, elapsedMs / budget))
        : 1 - Math.exp(-Math.max(0, elapsedMs) / 180_000)
      await onProgress(Math.min(85, Math.round(10 + ratio * 75)))
    },
  })

  if (polled.classification.kind === 'failed') {
    const message = polled.classification.message.trim()
    throw new Error(message || 'APIMart 任务失败')
  }
  if (bounded && (polled.timedOut || polled.classification.kind === 'pending')) {
    throw new Error(`APIMart 任务轮询超时 · taskId=${taskId}`)
  }
  return { taskId, payload: polled.payload }
}

export async function probe(
  cfg: ApimartHttpConfig,
): Promise<{ ok: boolean; detail?: string }> {
  try {
    const res = await apimartFetch(cfg, '/v1/models', { method: 'GET' })
    if (res.ok || res.status === 404 || res.status === 405) {
      return { ok: true, detail: `reachable (${res.status})` }
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, detail: `auth failed (${res.status})` }
    }
    return { ok: false, detail: `status ${res.status}` }
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'network error',
    }
  }
}
