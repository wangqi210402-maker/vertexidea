import {
  ApiPath,
  isRealtimeEventEnvelope,
  type RealtimeEventEnvelope,
} from '@vertexidea/shared'

export type SseHandlers = {
  onEvent?: (event: RealtimeEventEnvelope) => void
  onError?: (err: Event) => void
  onOpen?: () => void
}

const SSE_RETRY_MS = [400, 1_000, 2_000, 5_000] as const

function sseRetryDelay(attempt: number): number {
  const index = Math.min(Math.max(attempt, 0), SSE_RETRY_MS.length - 1)
  return SSE_RETRY_MS[index] ?? SSE_RETRY_MS[SSE_RETRY_MS.length - 1]!
}

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      resolve()
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Subscribe to user-scoped SSE. Uses fetch+stream when possible so Bearer
 * Authorization can be sent (EventSource cannot set custom headers).
 * The stream is reopened after a deploy drops it, with Last-Event-ID catch-up.
 */
export function subscribeUserEvents(
  token: string,
  handlers: SseHandlers,
  opts?: { lastEventId?: number; signal?: AbortSignal },
): { close: () => void } {
  const ac = new AbortController()
  if (opts?.signal) {
    opts.signal.addEventListener('abort', () => ac.abort(), { once: true })
  }

  let lastSeq = opts?.lastEventId ?? 0
  let attempt = 0

  void (async () => {
    while (!ac.signal.aborted) {
      try {
        const url = new URL(ApiPath.events, window.location.origin)
        if (lastSeq > 0) url.searchParams.set('lastEventId', String(lastSeq))
        const res = await fetch(url.toString(), {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
            ...(lastSeq > 0 ? { 'Last-Event-ID': String(lastSeq) } : {}),
          },
          signal: ac.signal,
        })
        if (res.status === 401) {
          handlers.onError?.(new Event('error'))
          return
        }
        if (!res.ok || !res.body) {
          handlers.onError?.(new Event('error'))
          await waitForRetry(sseRetryDelay(attempt), ac.signal)
          attempt += 1
          continue
        }
        attempt = 0
        handlers.onOpen?.()
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let closed = false
        while (!closed) {
          const { done, value } = await reader.read()
          if (done) {
            closed = true
            break
          }
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() ?? ''
          for (const part of parts) {
            const dataLine = part
              .split('\n')
              .find((line) => line.startsWith('data:'))
            if (!dataLine) continue
            const raw = dataLine.slice(5).trim()
            if (!raw || raw.startsWith(':')) continue
            try {
              const parsed: unknown = JSON.parse(raw)
              if (isRealtimeEventEnvelope(parsed)) {
                if (parsed.seq > lastSeq) lastSeq = parsed.seq
                handlers.onEvent?.(parsed)
              }
            } catch {
              /* ignore malformed chunk */
            }
          }
        }
      } catch (err) {
        if (ac.signal.aborted) return
        handlers.onError?.(err instanceof Event ? err : new Event('error'))
      }
      if (ac.signal.aborted) return
      await waitForRetry(sseRetryDelay(attempt), ac.signal)
      attempt += 1
    }
  })()

  return {
    close: () => ac.abort(),
  }
}
