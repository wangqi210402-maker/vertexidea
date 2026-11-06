import { describe, it, expect, beforeEach } from 'vitest'
import type { Redis } from 'ioredis'
import {
  syncQuotaBalance,
  reserveQuota,
  commitQuota,
  rollbackQuota,
  getQuotaSnapshot,
} from './quota.js'

/**
 * Minimal Redis stand-in for quota HASH + STRING + EVAL scripts.
 * Implements only what quota.ts needs.
 */
class MemoryRedis {
  private hashes = new Map<string, Map<string, string>>()
  private strings = new Map<string, string>()

  async hset(
    key: string,
    ...args: (string | Record<string, string>)[]
  ): Promise<number> {
    let map = this.hashes.get(key)
    if (!map) {
      map = new Map()
      this.hashes.set(key, map)
    }
    if (typeof args[0] === 'object') {
      for (const [k, v] of Object.entries(args[0])) map.set(k, String(v))
      return Object.keys(args[0]).length
    }
    for (let i = 0; i < args.length; i += 2) {
      map.set(String(args[i]), String(args[i + 1]))
    }
    return args.length / 2
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.hashes.get(key)?.get(field) ?? null
  }

  async hmget(key: string, ...fields: string[]): Promise<(string | null)[]> {
    const map = this.hashes.get(key)
    return fields.map((f) => map?.get(f) ?? null)
  }

  async get(key: string): Promise<string | null> {
    return this.strings.get(key) ?? null
  }

  async set(key: string, value: string): Promise<'OK'> {
    this.strings.set(key, value)
    return 'OK'
  }

  async incr(key: string): Promise<number> {
    const n = Number(this.strings.get(key) ?? 0) + 1
    this.strings.set(key, String(n))
    return n
  }

  async decr(key: string): Promise<number> {
    const n = Number(this.strings.get(key) ?? 0) - 1
    this.strings.set(key, String(n))
    return n
  }

  async eval(
    script: string,
    _numKeys: number,
    key: string,
    costStr: string,
  ): Promise<unknown> {
    const cost = Number(costStr)
    const map = this.hashes.get(key) ?? new Map<string, string>()
    this.hashes.set(key, map)
    const bal = Number(map.get('balance') ?? 0)
    const reserved = Number(map.get('reserved') ?? 0)

    if (script.includes('HINCRBY') && script.includes('available')) {
      const available = bal - reserved
      if (available < cost) return [0, bal, reserved, available]
      map.set('reserved', String(reserved + cost))
      return [1, bal, reserved + cost, available - cost]
    }
    if (script.includes('balance') && script.includes('reserved') && script.includes('newBal')) {
      const newReserved = Math.max(0, reserved - cost)
      const newBal = Math.max(0, bal - cost)
      map.set('reserved', String(newReserved))
      map.set('balance', String(newBal))
      return [newBal, newReserved]
    }
    // rollback
    const newReserved = Math.max(0, reserved - cost)
    map.set('reserved', String(newReserved))
    return [bal, newReserved]
  }
}

describe('quota reserve/commit/rollback', () => {
  const orgId = 'org_test'
  let redis: Redis

  beforeEach(async () => {
    redis = new MemoryRedis() as unknown as Redis
    await syncQuotaBalance(redis, orgId, 100)
  })

  it('reserves points atomically', async () => {
    const r = await reserveQuota(redis, orgId, 30)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.snapshot.reserved).toBe(30)
    expect(r.snapshot.available).toBe(70)

    const snap = await getQuotaSnapshot(redis, orgId)
    expect(snap.balance).toBe(100)
    expect(snap.reserved).toBe(30)
  })

  it('rejects reserve when insufficient', async () => {
    const r = await reserveQuota(redis, orgId, 150)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.code).toBe('VERTEX_QUOTA')
    expect(r.details.available).toBe(100)
  })

  it('commits reserved points', async () => {
    await reserveQuota(redis, orgId, 40)
    const after = await commitQuota(redis, orgId, 40)
    expect(after.balance).toBe(60)
    expect(after.reserved).toBe(0)
  })

  it('rollbacks reserved points', async () => {
    await reserveQuota(redis, orgId, 40)
    const after = await rollbackQuota(redis, orgId, 40)
    expect(after.balance).toBe(100)
    expect(after.reserved).toBe(0)
    expect(after.available).toBe(100)
  })

  it('enforces active job cap', async () => {
    await reserveQuota(redis, orgId, 10, { maxActiveJobs: 1 })
    const second = await reserveQuota(redis, orgId, 10, { maxActiveJobs: 1 })
    expect(second.ok).toBe(false)
  })
})
