import { HttpResponse, type JsonBodyType } from 'msw'
import type { IdempotencyBody } from '../store/idempotency.js'
import { mockDb } from '../store/db.js'

export function replayIdempotent(
  userId: string,
  route: string,
  key: string,
): Response | null {
  const cached = mockDb.idempotency.get(userId, route, key)
  if (!cached) return null
  return HttpResponse.json(cached.body as JsonBodyType, {
    status: cached.status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function rememberIdempotent(
  userId: string,
  route: string,
  key: string,
  response: Response,
): Promise<Response> {
  const payload = (await response.clone().json()) as IdempotencyBody
  mockDb.idempotency.set(userId, route, key, response.status, payload)
  return response
}
