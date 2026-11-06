import type { Redis } from 'ioredis'
import { VertexErrorCode } from '@vertexidea/shared'

export type IdempotencyCached = {
  status: number
  body: unknown
}

const DEFAULT_TTL_SEC = 60 * 60 * 24

function idemKey(userId: string, route: string, key: string): string {
  return `idem:${userId}:${route}:${key}`
}

/**
 * Redis-backed Idempotency-Key store.
 * Same user+route+key replays the original status+body.
 */
export class IdempotencyStore {
  constructor(
    private readonly redis: Redis,
    private readonly ttlSec = DEFAULT_TTL_SEC,
  ) {}

  async get(
    userId: string,
    route: string,
    key: string,
  ): Promise<IdempotencyCached | null> {
    const raw = await this.redis.get(idemKey(userId, route, key))
    if (!raw) return null
    try {
      return JSON.parse(raw) as IdempotencyCached
    } catch {
      return null
    }
  }

  async set(
    userId: string,
    route: string,
    key: string,
    status: number,
    body: unknown,
  ): Promise<void> {
    const payload: IdempotencyCached = { status, body }
    await this.redis.set(
      idemKey(userId, route, key),
      JSON.stringify(payload),
      'EX',
      this.ttlSec,
    )
  }
}

export function missingIdempotencyError(): {
  code: typeof VertexErrorCode.VALIDATION
  message: string
} {
  return {
    code: VertexErrorCode.VALIDATION,
    message: 'Idempotency-Key required',
  }
}
