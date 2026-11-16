/** How long in-flight HTTP may finish after SSE clients are dropped. */
export const HTTP_DRAIN_MS = 2_000

/** Last resort so a stuck close cannot hold the process until systemd's SIGKILL. */
export const SHUTDOWN_DEADLINE_MS = 5_000

export type ClosableServer = {
  closeAllConnections?: () => void
}

/**
 * `server.close()` waits for every open socket. SSE clients never go idle,
 * so a publish used to sit in stop-sigterm until TimeoutStopSec.
 * After `drainMs`, destroy the leftovers. The listen port itself stays with
 * the systemd socket unit when one is configured.
 */
export async function finishClose(
  server: ClosableServer,
  closing: Promise<void>,
  drainMs = HTTP_DRAIN_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const force = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      try {
        server.closeAllConnections?.()
      } catch {
        /* server already stopped */
      }
      resolve()
    }, drainMs)
    timer.unref?.()
  })
  try {
    await Promise.race([closing, force])
    await closing
  } finally {
    if (timer) clearTimeout(timer)
  }
}
