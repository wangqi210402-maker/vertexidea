import { setupWorker, type SetupWorker } from 'msw/browser'
import { handlers } from './handlers/index.js'
import { mockDb, resetMockDb } from './store/db.js'

export type StartMockWorkerOptions = {
  /** MSW `onUnhandledRequest` (default: bypass). */
  onUnhandledRequest?: 'bypass' | 'warn' | 'error'
  /** Quiet console banner in Vite. */
  quiet?: boolean
  /** Reset in-memory store before starting. */
  resetStore?: boolean
}

let worker: SetupWorker | null = null

/**
 * Start the browser MSW worker for Vite/dev.
 * Call once from the web app bootstrap when mock mode is enabled.
 */
export async function startMockWorker(
  options: StartMockWorkerOptions = {},
): Promise<SetupWorker> {
  if (options.resetStore) {
    resetMockDb()
  }

  if (!worker) {
    worker = setupWorker(...handlers)
  }

  await worker.start({
    onUnhandledRequest: options.onUnhandledRequest ?? 'bypass',
    quiet: options.quiet ?? true,
  })

  return worker
}

export function getMockWorker(): SetupWorker | null {
  return worker
}

export async function stopMockWorker(): Promise<void> {
  if (worker) {
    worker.stop()
  }
}

export { mockDb, resetMockDb, handlers }
