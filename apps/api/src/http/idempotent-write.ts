import type { IdempotencyStore } from '../infra/idempotency.js'

export async function withWriteIdempotency<T>(
  store: IdempotencyStore,
  actor: string,
  route: string,
  key: string,
  requestId: string,
  run: () => Promise<T>,
): Promise<{ status: number; body: unknown }> {
  const cached = await store.get(actor, route, key)
  if (cached) return cached
  const data = await run()
  const body = {
    ok: true as const,
    data,
    meta: { requestId },
  }
  await store.set(actor, route, key, 200, body)
  return { status: 200, body }
}
