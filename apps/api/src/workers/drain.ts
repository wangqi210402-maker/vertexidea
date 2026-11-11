const DRAIN_LIMIT_MS = 30 * 60 * 1000
const DRAIN_POLL_MS = 500

type DrainWorker = {
  pause: (doNotWaitActive?: boolean) => Promise<void>
  close: (force?: boolean) => Promise<void>
}

/**
 * Stop taking new queue jobs, wait until none are active, then close.
 * `close` is not forced, so a job still inside its processor is not aborted.
 */
export async function drainWorker(deps: {
  worker: DrainWorker
  activeCount: () => Promise<number>
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  limitMs?: number
}): Promise<void> {
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  const now = deps.now ?? Date.now
  const limitMs = deps.limitMs ?? DRAIN_LIMIT_MS
  await deps.worker.pause(true)
  const deadline = now() + limitMs
  while (now() < deadline) {
    if ((await deps.activeCount()) === 0) break
    await sleep(DRAIN_POLL_MS)
  }
  await deps.worker.close(false)
}
