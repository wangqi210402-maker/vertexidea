/**
 * Ambient types for packages/mock browser entry.
 * Authoritative export: `startMockWorker` (see packages/mock/src/browser.ts).
 */
declare module '@vertexidea/mock/browser' {
  export type StartMockWorkerOptions = {
    onUnhandledRequest?: 'bypass' | 'warn' | 'error'
    quiet?: boolean
    resetStore?: boolean
  }

  export function startMockWorker(
    options?: StartMockWorkerOptions,
  ): Promise<unknown>

  /** Optional fallback names during mock ownership handoff. */
  export function startVertexMock(): Promise<unknown>

  export const worker: {
    start: (options?: {
      onUnhandledRequest?: 'bypass' | 'warn' | 'error'
    }) => Promise<unknown>
  }
}
