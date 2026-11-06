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

/**
 * Subscribe to user-scoped SSE. Uses fetch+stream when possible so Bearer
 * Authorization can be sent (EventSource cannot set custom headers).
 */
export function subscribeUserEvents(
  token: string,
  handlers: SseHandlers,
  opts?: { lastEventId?: number; signal?: AbortSignal },
): { close: () => void } {
  const url = new URL(ApiPath.events, window.location.origin)
  if (opts?.lastEventId != null && opts.lastEventId > 0) {
    url.searchParams.set('lastEventId', String(opts.lastEventId))
  }

  const ac = new AbortController()
  if (opts?.signal) {
    opts.signal.addEventListener('abort', () => ac.abort(), { once: true })
  }

  void (async () => {
    try {
      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
          ...(opts?.lastEventId
            ? { 'Last-Event-ID': String(opts.lastEventId) }
            : {}),
        },
        signal: ac.signal,
      })
      if (!res.ok || !res.body) {
        handlers.onError?.(new Event('error'))
        return
      }
      handlers.onOpen?.()
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''
        for (const part of parts) {
          const dataLine = part
            .split('\n')
            .find((l) => l.startsWith('data:'))
          if (!dataLine) continue
          const raw = dataLine.slice(5).trim()
          if (!raw || raw.startsWith(':')) continue
          try {
            const parsed: unknown = JSON.parse(raw)
            if (isRealtimeEventEnvelope(parsed)) {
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
  })()

  return {
    close: () => ac.abort(),
  }
}
