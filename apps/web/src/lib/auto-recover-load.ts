/**
 * Read-path self-healing helpers (ACCEPTANCE A11).
 * Transient failures re-fetch the API — never treat “click retry” as the design.
 */

/** Default backoff aligned with AuthContext `/me` recovery. */
export const DEFAULT_BACKOFF_MS = [0, 400, 1000] as const

/** While degraded, revalidate on this interval until success (then stop). */
export const DEGRADED_POLL_MS = 20_000

export const RECOVERING_MESSAGE = '连接异常，正在自动恢复…'

function readHttpStatus(err: unknown): number | null {
  if (
    err &&
    typeof err === 'object' &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
  ) {
    return (err as { status: number }).status
  }
  return null
}

function readUnauthorized(err: unknown, status: number | null): boolean {
  if (
    err &&
    typeof err === 'object' &&
    'isUnauthorized' in err &&
    typeof (err as { isUnauthorized: unknown }).isUnauthorized === 'boolean'
  ) {
    return (err as { isUnauthorized: boolean }).isUnauthorized
  }
  return status === 401
}

export function isTransientError(err: unknown): boolean {
  const status = readHttpStatus(err)
  if (status != null) {
    if (readUnauthorized(err, status)) return false
    if (status >= 500) return true
    if (status === 408 || status === 429 || status === 0) return true
    return false
  }
  if (err instanceof TypeError) return true
  if (err instanceof DOMException && err.name === 'AbortError') return false
  if (err instanceof Error) {
    const msg = err.message.toLowerCase()
    if (msg.includes('failed to fetch') || msg.includes('network')) return true
    if (msg.includes('timeout') || msg.includes('timed out')) return true
  }
  return false
}

export type RunWithBackoffOptions = {
  delaysMs?: readonly number[]
  signal?: AbortSignal
  /** Return false to stop retrying (e.g. non-transient). Default: isTransientError. */
  shouldRetry?: (err: unknown) => boolean
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }
    const id = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(id)
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Run `fn` with capped backoff. Non-transient errors throw immediately.
 * Exhausted transient failures throw the last error.
 */
export async function runWithBackoff<T>(
  fn: () => Promise<T>,
  options: RunWithBackoffOptions = {},
): Promise<T> {
  const delays = options.delaysMs ?? DEFAULT_BACKOFF_MS
  const shouldRetry = options.shouldRetry ?? isTransientError
  const sleep = options.sleep ?? defaultSleep
  let lastErr: unknown
  for (let i = 0; i < delays.length; i++) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new DOMException('Aborted', 'AbortError')
    }
    const wait = delays[i] ?? 0
    if (wait > 0) await sleep(wait, options.signal)
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      const more = i < delays.length - 1
      if (!more || !shouldRetry(err)) throw err
    }
  }
  throw lastErr
}

export type RecoverTriggersOptions = {
  /** Poll while degraded; omit or 0 to disable interval. */
  intervalMs?: number
  /** Called when tab becomes visible, network online, or interval fires. */
  onRecover: () => void
}

/**
 * Subscribe to visibility / online / optional degraded poll.
 * Returns unsubscribe.
 */
export function subscribeRecoverTriggers(
  options: RecoverTriggersOptions,
): () => void {
  const { onRecover, intervalMs = DEGRADED_POLL_MS } = options

  const onVisible = () => {
    if (document.visibilityState === 'visible') onRecover()
  }
  const onOnline = () => onRecover()

  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)

  let timer: number | undefined
  if (intervalMs > 0) {
    timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') onRecover()
    }, intervalMs)
  }

  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onOnline)
    if (timer != null) window.clearInterval(timer)
  }
}

export type AutoRecoverController = {
  /** Run load with backoff; on success clears degraded. On transient exhaust, marks degraded and keeps listening. */
  run: () => Promise<void>
  /** Tear down triggers / abort in-flight. */
  dispose: () => void
  /** True after transient exhaust until a successful run. */
  isDegraded: () => boolean
}

export type CreateAutoRecoverLoadOptions = {
  load: () => Promise<void>
  delaysMs?: readonly number[]
  intervalMs?: number
  /** Invoked when entering / leaving degraded (for UI “正在自动恢复…”). */
  onDegradedChange?: (degraded: boolean) => void
}

/**
 * Wire one read surface: backoff load + keep retrying via triggers while degraded.
 */
export function createAutoRecoverLoad(
  options: CreateAutoRecoverLoadOptions,
): AutoRecoverController {
  let degraded = false
  let disposed = false
  let inFlight: Promise<void> | null = null
  let abort: AbortController | null = null
  let unsubTriggers: (() => void) | null = null

  const setDegraded = (next: boolean) => {
    if (degraded === next) return
    degraded = next
    if (!disposed) options.onDegradedChange?.(next)
    if (next && !unsubTriggers && !disposed) {
      unsubTriggers = subscribeRecoverTriggers({
        intervalMs: options.intervalMs ?? DEGRADED_POLL_MS,
        onRecover: () => {
          void run()
        },
      })
    }
    if (!next && unsubTriggers) {
      unsubTriggers()
      unsubTriggers = null
    }
  }

  const run = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (inFlight) return inFlight
    abort?.abort()
    abort = new AbortController()
    const signal = abort.signal
    inFlight = (async () => {
      try {
        await runWithBackoff(() => options.load(), {
          delaysMs: options.delaysMs,
          signal,
        })
        if (!disposed) setDegraded(false)
      } catch (err) {
        if (signal.aborted || disposed) return
        if (isTransientError(err)) {
          setDegraded(true)
          return
        }
        setDegraded(false)
        throw err
      } finally {
        inFlight = null
      }
    })()
    return inFlight
  }

  return {
    run,
    dispose: () => {
      disposed = true
      abort?.abort()
      unsubTriggers?.()
      unsubTriggers = null
      degraded = false
    },
    isDegraded: () => degraded,
  }
}
