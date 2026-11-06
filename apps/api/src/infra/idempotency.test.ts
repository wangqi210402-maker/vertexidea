import { describe, it, expect, beforeEach } from 'vitest'
import type { Redis } from 'ioredis'
import { IdempotencyStore } from './idempotency.js'

class MemoryRedis {
  private store = new Map<string, { value: string; exp?: number }>()

  async get(key: string): Promise<string | null> {
    const row = this.store.get(key)
    if (!row) return null
    if (row.exp != null && Date.now() > row.exp) {
      this.store.delete(key)
      return null
    }
    return row.value
  }

  async set(
    key: string,
    value: string,
    mode?: string,
    ttl?: number,
  ): Promise<'OK'> {
    let exp: number | undefined
    if (mode === 'EX' && typeof ttl === 'number') {
      exp = Date.now() + ttl * 1000
    }
    this.store.set(key, { value, exp })
    return 'OK'
  }
}

describe('IdempotencyStore', () => {
  let store: IdempotencyStore

  beforeEach(() => {
    store = new IdempotencyStore(new MemoryRedis() as unknown as Redis, 60)
  })

  it('returns null on miss', async () => {
    const hit = await store.get('u1', 'POST /jobs', 'key-a')
    expect(hit).toBeNull()
  })

  it('replays same key', async () => {
    const body = { ok: true, data: { id: 'job_1' } }
    await store.set('u1', 'POST /jobs', 'key-a', 200, body)
    const hit = await store.get('u1', 'POST /jobs', 'key-a')
    expect(hit).toEqual({ status: 200, body })
  })

  it('isolates by user and route', async () => {
    await store.set('u1', 'POST /jobs', 'k', 200, { a: 1 })
    expect(await store.get('u2', 'POST /jobs', 'k')).toBeNull()
    expect(await store.get('u1', 'POST /products', 'k')).toBeNull()
  })
})
