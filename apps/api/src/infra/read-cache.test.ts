import { describe, expect, it } from 'vitest'
import {
  HOT_INDEX_TTL_SEC,
  ReadCache,
  hotTtl,
  CACHEABLE_ID_ABUSE_LIMIT,
  isCacheableId,
  type HotRedis,
} from './read-cache.js'

class MemoryRedis implements HotRedis {
  private strings = new Map<string, { value: string; exp?: number }>()
  private sets = new Map<string, { members: Set<string>; exp?: number }>()
  readonly expirations = new Map<string, number>()

  async get(key: string): Promise<string | null> {
    return this.peek(key)
  }

  async set(
    key: string,
    value: string,
    expiryMode: 'EX' | 'PX',
    ttl: number,
    nx?: 'NX',
  ): Promise<'OK' | null> {
    if (nx === 'NX' && this.peek(key) != null) return null
    const exp =
      expiryMode === 'EX' ? Date.now() + ttl * 1000 : Date.now() + ttl
    this.strings.set(key, { value, exp })
    if (expiryMode === 'EX') this.expirations.set(key, ttl)
    return 'OK'
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0
    for (const key of keys) {
      if (this.strings.delete(key)) n += 1
      if (this.sets.delete(key)) n += 1
    }
    return n
  }

  async sadd(key: string, member: string): Promise<number> {
    const row = this.liveSet(key) ?? { members: new Set<string>() }
    const before = row.members.size
    row.members.add(member)
    this.sets.set(key, row)
    return row.members.size === before ? 0 : 1
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.liveSet(key)?.members ?? [])]
  }

  async expire(key: string, seconds: number): Promise<number> {
    const row = this.sets.get(key)
    if (!row) return 0
    row.exp = Date.now() + seconds * 1000
    this.expirations.set(key, seconds)
    return 1
  }

  async incr(key: string): Promise<number> {
    const cur = this.peek(key)
    const next = (cur == null ? 0 : Number(cur)) + 1
    if (!Number.isFinite(next)) throw new Error('not an integer')
    const existing = this.strings.get(key)
    this.strings.set(key, { value: String(next), exp: existing?.exp })
    return next
  }

  /**
   * Lock refresh compares the token, then PEXPIRE, with no await between.
   * The store script compares hotgen — a missing key is generation 0 — then
   * SET, SADD, and EXPIRE the index, also with no await between the compare
   * and the writes.
   */
  async eval(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<number> {
    if (script.includes('SADD')) {
      const keys = args.slice(0, numKeys).map(String)
      const argv = args.slice(numKeys)
      const genKey = keys[0] ?? ''
      const dataKey = keys[1] ?? ''
      const indexKey = keys[2] ?? ''
      const seenGen = String(argv[0] ?? '')
      const payload = String(argv[1] ?? '')
      const redisTtl = Number(argv[2])
      const indexTtl = Number(argv[3])
      const current = this.peek(genKey) ?? '0'
      if (current !== seenGen) return 0
      this.strings.set(dataKey, {
        value: payload,
        exp: Date.now() + redisTtl * 1000,
      })
      this.expirations.set(dataKey, redisTtl)
      const row = this.liveSet(indexKey) ?? { members: new Set<string>() }
      row.members.add(dataKey)
      row.exp = Date.now() + indexTtl * 1000
      this.sets.set(indexKey, row)
      this.expirations.set(indexKey, indexTtl)
      return 1
    }
    if (!script.includes('pexpire')) throw new Error('unknown redis script')
    const key = String(args[0])
    const token = String(args[1])
    const ttl = Number(args[2])
    const cur = this.peek(key)
    if (cur == null || cur !== token) return 0
    const row = this.strings.get(key)
    if (!row) return 0
    row.exp = Date.now() + ttl
    return 1
  }

  private peek(key: string): string | null {
    const row = this.strings.get(key)
    if (!row) return null
    if (row.exp != null && Date.now() > row.exp) {
      this.strings.delete(key)
      return null
    }
    return row.value
  }

  private liveSet(key: string): { members: Set<string>; exp?: number } | null {
    const row = this.sets.get(key)
    if (!row) return null
    if (row.exp != null && Date.now() > row.exp) {
      this.sets.delete(key)
      return null
    }
    return row
  }
}

class DownRedis implements HotRedis {
  async get(): Promise<string | null> {
    throw new Error('redis down')
  }
  async set(): Promise<never> {
    throw new Error('redis down')
  }
  async del(): Promise<never> {
    throw new Error('redis down')
  }
  async sadd(): Promise<never> {
    throw new Error('redis down')
  }
  async smembers(): Promise<string[]> {
    throw new Error('redis down')
  }
  async expire(): Promise<never> {
    throw new Error('redis down')
  }
  async incr(): Promise<never> {
    throw new Error('redis down')
  }
  async eval(): Promise<never> {
    throw new Error('redis down')
  }
}

const scope = {
  orgId: 'org_1',
  projectId: 'prj_1',
  resource: 'assets',
  variant: { op: 'list', page: 1 },
}

describe('ReadCache', () => {
  it('serves the second identical read from Redis', async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return { items: ['a'] }
    }
    const first = await cache.read({ ...scope, load })
    const second = await cache.read({ ...scope, load })
    expect(first).toEqual({ items: ['a'] })
    expect(second).toEqual({ items: ['a'] })
    expect(loads).toBe(1)
    expect([...redis.expirations.values()]).toContain(60)
    expect([...redis.expirations.values()]).toContain(HOT_INDEX_TTL_SEC)
  })

  it('treats key order as the same query', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return 1
    }
    await cache.read({ ...scope, variant: { b: 1, a: 2 }, load })
    await cache.read({ ...scope, variant: { a: 2, b: 1 }, load })
    expect(loads).toBe(1)
  })

  it('caches a missing id so the second get does not load', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return null
    }
    const opts = {
      ...scope,
      variant: { op: 'get', id: 'ast_missing' },
      negative: true,
      load,
    }
    expect(await cache.read(opts)).toBeNull()
    expect(await cache.read(opts)).toBeNull()
    expect(loads).toBe(1)
  })

  it('does not cache a loader failure', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      throw new Error('postgres down')
    }
    const opts = { ...scope, load }
    await expect(cache.read(opts)).rejects.toThrow('postgres down')
    await expect(cache.read(opts)).rejects.toThrow('postgres down')
    expect(loads).toBe(2)
  })

  it('loads once across two cache instances for the same key', async () => {
    const redis = new MemoryRedis()
    const a = new ReadCache(redis, { random: () => 0 })
    const b = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const load = async () => {
      loads += 1
      await gate
      return 'cold'
    }
    const first = a.read({ ...scope, load })
    const second = b.read({ ...scope, load })
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(loads).toBe(1)
    release()
    await expect(Promise.all([first, second])).resolves.toEqual(['cold', 'cold'])
    expect(loads).toBe(1)
  })

  it('returns the stale value and refreshes it once', async () => {
    let now = 1_000_000
    const cache = new ReadCache(new MemoryRedis(), {
      now: () => now,
      random: () => 0,
    })
    let loads = 0
    let value = 'old'
    const load = async () => {
      loads += 1
      return value
    }
    const opts = { ...scope, signedTtlSec: 900, load }
    expect(await cache.read(opts)).toBe('old')
    value = 'new'
    now += 46_000
    expect(await cache.read(opts)).toBe('old')
    for (let i = 0; i < 20 && loads < 2; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    expect(loads).toBe(2)
    expect(await cache.read(opts)).toBe('new')
    expect(loads).toBe(2)
  })

  it('holds the lock across a load longer than the lock ttl', async () => {
    const redis = new MemoryRedis()
    const a = new ReadCache(redis, { random: () => 0, lockMs: 200 })
    const b = new ReadCache(redis, { random: () => 0, lockMs: 200 })
    let loads = 0
    let entered!: () => void
    const enteredGate = new Promise<void>((resolve) => {
      entered = resolve
    })
    const load = async () => {
      loads += 1
      entered()
      await new Promise((resolve) => setTimeout(resolve, 500))
      return 'slow'
    }
    const first = a.read({ ...scope, load })
    const second = b.read({ ...scope, load })
    await enteredGate
    await new Promise((resolve) => setTimeout(resolve, 350))
    expect(loads).toBe(1)
    await expect(Promise.all([first, second])).resolves.toEqual([
      'slow',
      'slow',
    ])
    expect(loads).toBe(1)
  })

  it('does not resurrect a value invalidated while the load is in flight', async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    let entered!: () => void
    let release!: () => void
    const enteredGate = new Promise<void>((resolve) => {
      entered = resolve
    })
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const load = async () => {
      loads += 1
      entered()
      await gate
      return 'stale'
    }
    const pending = cache.read({ ...scope, load })
    await enteredGate
    await cache.invalidate({
      orgId: scope.orgId,
      projectId: scope.projectId,
      resource: scope.resource,
    })
    release()
    await expect(pending).resolves.toBe('stale')
    const again = await cache.read({
      ...scope,
      load: async () => {
        loads += 1
        return 'fresh'
      },
    })
    expect(again).toBe('fresh')
    expect(loads).toBe(2)
  })

  it('does not return a payload written for an older generation', async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    expect(
      await cache.read({
        ...scope,
        load: async () => {
          loads += 1
          return 'old'
        },
      }),
    ).toBe('old')
    // Generation moved and the data key stayed, as if a store landed after
    // invalidate had already removed the index.
    await redis.incr(
      `hotgen:${scope.orgId}:${scope.projectId}:${scope.resource}`,
    )
    const again = await cache.read({
      ...scope,
      load: async () => {
        loads += 1
        return 'fresh'
      },
    })
    expect(again).toBe('fresh')
    expect(loads).toBe(2)
  })

  it('skips the store when generation changes after the pre-load read', async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    let entered!: () => void
    const enteredGate = new Promise<void>((resolve) => {
      entered = resolve
    })
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pending = cache.read({
      ...scope,
      load: async () => {
        loads += 1
        entered()
        await gate
        return 'stale'
      },
    })
    await enteredGate
    await redis.incr(
      `hotgen:${scope.orgId}:${scope.projectId}:${scope.resource}`,
    )
    release()
    await expect(pending).resolves.toBe('stale')
    expect(
      await redis.smembers(
        `hotidx:${scope.orgId}:${scope.projectId}:${scope.resource}`,
      ),
    ).toEqual([])
    const again = await cache.read({
      ...scope,
      load: async () => {
        loads += 1
        return 'fresh'
      },
    })
    expect(again).toBe('fresh')
    expect(loads).toBe(2)
  })

  it("keeps a user-scoped hit until that user's generation changes", async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return loads
    }
    const base = {
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'u1',
      resource: 'notifications',
      variant: { op: 'list', page: 1 },
      scope: 'user' as const,
      load,
    }
    expect(await cache.read(base)).toBe(1)
    await redis.incr('hotgen:org_1:prj_1:notifications')
    expect(await cache.read(base)).toBe(1)
    expect(loads).toBe(1)
    await redis.incr('hotgen:org_1:u:u1:notifications')
    expect(await cache.read(base)).toBe(2)
    expect(loads).toBe(2)
  })

  it('treats a missing or unreadable generation as a miss', async () => {
    const redis = new MemoryRedis()
    const cache = new ReadCache(redis, { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return loads === 1 ? 'old' : 'fresh'
    }
    expect(await cache.read({ ...scope, load })).toBe('old')
    const [dataKey] = await redis.smembers(
      `hotidx:${scope.orgId}:${scope.projectId}:${scope.resource}`,
    )
    if (dataKey == null) throw new Error('expected a cached key')
    await redis.set(
      dataKey,
      JSON.stringify({ exp: Date.now() + 60_000, data: 'old' }),
      'EX',
      60,
    )
    expect(await cache.read({ ...scope, load })).toBe('fresh')
    expect(loads).toBe(2)

    const redis2 = new MemoryRedis()
    const cache2 = new ReadCache(redis2, { random: () => 0 })
    let loads2 = 0
    const load2 = async () => {
      loads2 += 1
      return loads2 === 1 ? 'old' : 'fresh'
    }
    expect(await cache2.read({ ...scope, load: load2 })).toBe('old')
    await redis2.set(
      `hotgen:${scope.orgId}:${scope.projectId}:${scope.resource}`,
      'nope',
      'EX',
      60,
    )
    expect(await cache2.read({ ...scope, load: load2 })).toBe('fresh')
    expect(loads2).toBe(2)
  })

  it('reloads after the resource is invalidated', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return loads
    }
    expect(await cache.read({ ...scope, load })).toBe(1)
    await cache.invalidate({
      orgId: scope.orgId,
      projectId: scope.projectId,
      resource: scope.resource,
    })
    expect(await cache.read({ ...scope, load })).toBe(2)
  })

  it('shares user-scoped keys across projects and clears them without a project id', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return loads
    }
    const base = {
      orgId: 'org_1',
      userId: 'u1',
      resource: 'notifications',
      variant: { op: 'list', page: 1 },
      scope: 'user' as const,
      load,
    }
    expect(await cache.read({ ...base, projectId: 'prj_1' })).toBe(1)
    expect(await cache.read({ ...base, projectId: 'prj_2' })).toBe(1)
    expect(loads).toBe(1)
    await cache.invalidate({
      orgId: 'org_1',
      userId: 'u1',
      resource: 'notifications',
      scope: 'user',
    })
    expect(await cache.read({ ...base, projectId: 'prj_2' })).toBe(2)
    expect(loads).toBe(2)
  })

  it('keeps per-user keys apart', async () => {
    const cache = new ReadCache(new MemoryRedis(), { random: () => 0 })
    let loads = 0
    const load = async () => {
      loads += 1
      return loads
    }
    await cache.read({ ...scope, userId: 'u1', load })
    await cache.read({ ...scope, userId: 'u2', load })
    await cache.read({ ...scope, userId: 'u1', load })
    expect(loads).toBe(2)
  })

  it('caps cold loads when Redis is down', async () => {
    const cache = new ReadCache(new DownRedis(), { maxCold: 2, random: () => 0 })
    let current = 0
    let peak = 0
    const load = (n: number) => async () => {
      current += 1
      peak = Math.max(peak, current)
      await new Promise((resolve) => setTimeout(resolve, 40))
      current -= 1
      return n
    }
    const results = await Promise.all(
      [0, 1, 2, 3].map((n) =>
        cache.read({
          ...scope,
          variant: { op: 'list', page: n },
          load: load(n),
        }),
      ),
    )
    expect(results).toEqual([0, 1, 2, 3])
    expect(peak).toBe(2)
  })

  it('keeps the cached signature inside the signed-url lifetime', () => {
    expect(hotTtl(900, 0, false)).toEqual({ logical: 45, redisTtl: 60 })
    expect(hotTtl(900, 1, false)).toEqual({ logical: 54, redisTtl: 69 })
    const short = hotTtl(30, 1, false)
    expect(short.logical + 0).toBeLessThan(30)
    expect(short.redisTtl).toBeLessThan(30)
    expect(isCacheableId('ast_abc')).toBe(true)
    expect(isCacheableId('')).toBe(false)
    expect(isCacheableId('bad id')).toBe(false)
    expect(isCacheableId('../x')).toBe(false)
    expect(isCacheableId('a/b')).toBe(false)
    expect(isCacheableId('a\\b')).toBe(false)
  })

  it('accepts stored builtin ids even when org and project ids grow', () => {
    const org = `org_${'a'.repeat(64)}`
    const project = `proj_${'b'.repeat(64)}`
    const code = `lbm_${'c'.repeat(24)}`
    const modelId = `lbm_builtin_${org}_${project}_${code}`
    const slotId = `lbs_builtin_${org}_${project}_${code}_identity`
    expect(modelId.length).toBeGreaterThan(160)
    expect(slotId.length).toBeGreaterThan(modelId.length)
    expect(isCacheableId(modelId)).toBe(true)
    expect(isCacheableId(slotId)).toBe(true)
    expect(isCacheableId('lbm_' + 'd'.repeat(24))).toBe(true)
    expect(isCacheableId('a'.repeat(CACHEABLE_ID_ABUSE_LIMIT))).toBe(true)
    expect(isCacheableId('a'.repeat(CACHEABLE_ID_ABUSE_LIMIT + 1))).toBe(false)
  })
})
