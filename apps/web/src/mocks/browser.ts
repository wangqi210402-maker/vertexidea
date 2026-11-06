/**
 * Thin MSW bootstrap for v0.0.0.
 *
 * packages/mock package.json exports:
 *   "@vertexidea/mock/browser" → "./src/browser.ts"
 *
 * Expected export (authoritative):
 *   `startMockWorker` — starts MSW SetupWorker with Vertexidea /api/v0 handlers
 *
 * Fallback names kept for coordination if the export is renamed:
 *   `worker` | `startVertexMock`
 *
 * Never import mockDb / store from this package — HTTP /api/v0 only after start.
 */
export async function enableMocking(): Promise<void> {
  if (!import.meta.env.DEV) return

  try {
    const mod = await import('@vertexidea/mock/browser')

    if (typeof mod.startMockWorker === 'function') {
      await mod.startMockWorker({ onUnhandledRequest: 'bypass', quiet: true })
      return
    }

    if (typeof mod.startVertexMock === 'function') {
      await mod.startVertexMock()
      return
    }

    if (mod.worker && typeof mod.worker.start === 'function') {
      await mod.worker.start({ onUnhandledRequest: 'bypass' })
      return
    }

    throw new Error(
      '[vertexidea/web] @vertexidea/mock/browser missing export `startMockWorker` (or worker / startVertexMock). Ensure apps/web/public/mockServiceWorker.js exists (pnpm --filter @vertexidea/mock exec msw init ../../apps/web/public --save).',
    )
  } catch (err) {
    console.error(
      '[vertexidea/web] MSW failed to start — /api/v0 will not work. Check public/mockServiceWorker.js.',
      err,
    )
    throw err
  }
}
