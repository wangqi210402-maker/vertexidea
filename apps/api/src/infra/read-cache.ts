import { createHash } from 'node:crypto'

/**
 * Hot-read cache. Postgres is the durable store; this layer serves a repeated
 * read of the same query from Redis.
 *
 * Penetration: a missing id is stored as a short-lived null.
 * Stampede: one in-process flight plus a Redis lock. The holder refreshes
 * the lock until the load finishes; waiters do not start a second load
 * while that lock is held.
 * Avalanche: TTL jitter, and invalidation deletes only that resource's keys.
 * Redis down: the read falls through to the loader, with a per-process cap
 * on concurrent cold loads.
 *
 * The cached value is the already-signed DTO plus the resource generation.
 * Its logical TTL, including the stale window, stays inside `signedTtlSec`
 * so a signature is not served after it expires. A mismatched, missing, or
 * unreadable generation is a miss, not a stale hit.
 */

export const HotResource = {
  assets: 'assets',
  imageSets: 'image-sets',
  library: 'library',
  products: 'products',
  templates: 'templates',
  jobs: 'jobs',
  notifications: 'notifications',
  workbench: 'workbench',
} as const

export const HOT_LIST_TTL_SEC = 45
export const HOT_NEGATIVE_TTL_SEC = 20
export const HOT_GRACE_SEC = 15
export const HOT_JITTER_RATIO = 0.2
export const HOT_LOCK_MS = 3000
export const HOT_WAIT_MS = 30_000
export const HOT_COLD_CONCURRENCY = 8
export const HOT_INDEX_TTL_SEC = 86_400

/**
 * Abuse ceiling for one path segment. Not an ID format: writers mint ids
 * with `newId`, and older builtin rows embed org, project, and source code.
 * The hot-read key hashes the variant, so this does not size the Redis key.
 */
export const CACHEABLE_ID_ABUSE_LIMIT = 1024

/**
 * Extend the lock only when we still own it. MemoryRedis.eval performs the
 * same get-then-pexpire with no await between the two, so the fake matches
 * the atomicity of this script.
 */
const REFRESH_LOCK_LUA = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('pexpire', KEYS[1], ARGV[2])
end
return 0
`

/**
 * Write the payload and index member only while hotgen is still the
 * generation observed before load(). A missing hotgen key is generation 0.
 * MemoryRedis.eval performs the compare and the writes with no await between
 * them, so the fake matches the atomicity of this script.
 */
const STORE_IF_GEN_LUA = `
local current = redis.call('GET', KEYS[1])
if not current then
  current = '0'
end
if current ~= ARGV[1] then
  return 0
end
redis.call('SET', KEYS[2], ARGV[2], 'EX', tonumber(ARGV[3]))
redis.call('SADD', KEYS[3], KEYS[2])
redis.call('EXPIRE', KEYS[3], tonumber(ARGV[4]))
return 1
`

/** Reject a path-unsafe id. Length is only the abuse ceiling above. */
export function isCacheableId(id: string): boolean {
  if (id.length < 1 || id.length > CACHEABLE_ID_ABUSE_LIMIT) return false
  if (/[\s/\\]/.test(id) || id.includes('..')) return false
  return true
}

export type HotRedis = {
  get(key: string): Promise<string | null>
  set(
    key: string,
    value: string,
    expiryMode: 'EX' | 'PX',
    ttl: number,
    nx?: 'NX',
  ): Promise<unknown>
  del(...keys: string[]): Promise<unknown>
  sadd(key: string, member: string): Promise<unknown>
  smembers(key: string): Promise<string[]>
  expire(key: string, seconds: number): Promise<unknown>
  incr(key: string): Promise<number>
  eval(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown>
}

export type HotReadOptions<T> = {
  orgId: string
  projectId: string
  /**
   * Set for per-user resources that still belong to one project (jobs,
   * workbench). Notification reads set `scope: 'user'` and ignore projectId
   * in the key, because notification rows are not project-scoped.
   */
  userId?: string
  resource: string
  variant: unknown
  /** Omit the project segment. Used only for notifications. */
  scope?: 'user'
  /** Signature lifetime of URLs inside the payload. Logical TTL stays below it. */
  signedTtlSec?: number
  /** Cache a null loader result so a missing id does not hit Postgres again. */
  negative?: boolean
  load: () => Promise<T>
}

type HotKeyScope = {
  orgId: string
  projectId?: string
  userId?: string
  resource: string
  scope?: 'user'
}

type Envelope = { exp: number; gen: string; data: unknown }

type Cached =
  | { state: 'down' }
  | { state: 'miss' }
  | { state: 'fresh'; data: unknown }
  | { state: 'stale'; data: unknown }

const WAIT_TIMEOUT = Symbol('hot-wait-timeout')
const WAIT_LOCK_GONE = Symbol('hot-lock-gone')

export function hotTtl(
  signedTtlSec: number | undefined,
  random: number,
  negative: boolean,
): { logical: number; redisTtl: number } {
  if (negative) {
    const jitter = Math.floor(HOT_NEGATIVE_TTL_SEC * HOT_JITTER_RATIO * random)
    const logical = HOT_NEGATIVE_TTL_SEC + jitter
    return { logical, redisTtl: logical + HOT_GRACE_SEC }
  }
  const ceiling =
    signedTtlSec == null
      ? Number.POSITIVE_INFINITY
      : Math.max(1, signedTtlSec - 1)
  let base = Math.min(HOT_LIST_TTL_SEC, ceiling)
  if (signedTtlSec != null) {
    base = Math.min(base, Math.max(1, signedTtlSec - 60))
  }
  const jitter = Math.min(
    Math.floor(base * HOT_JITTER_RATIO * random),
    Math.max(0, ceiling - base),
  )
  const logical = base + jitter
  const grace =
    signedTtlSec == null
      ? HOT_GRACE_SEC
      : Math.min(HOT_GRACE_SEC, Math.max(0, signedTtlSec - logical - 1))
  return { logical, redisTtl: Math.max(1, logical + grace) }
}

function stable(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(obj[key])}`)
    .join(',')}}`
}

/** Envelope generation. A missing field, a fraction, or non-canonical text is unreadable. */
function canonicalGen(value: unknown): string | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) return null
    return String(value)
  }
  if (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)) {
    const asNumber = Number(value)
    if (!Number.isSafeInteger(asNumber) || String(asNumber) !== value) return null
    return value
  }
  return null
}

/** A missing hotgen key is generation 0. Any other unreadable value is null. */
function generationFromRedis(raw: string | null): string | null {
  if (raw == null) return '0'
  return canonicalGen(raw)
}

function parseEnvelope(raw: string): Envelope | null {
  try {
    const value = JSON.parse(raw) as { exp?: unknown; gen?: unknown; data?: unknown }
    if (!value || typeof value !== 'object' || typeof value.exp !== 'number') return null
    if (!('data' in value)) return null
    const gen = canonicalGen(value.gen)
    if (gen == null) return null
    return { exp: value.exp, gen, data: value.data }
  } catch {
    return null
  }
}

export class ReadCache {
  private readonly inflight = new Map<string, Promise<unknown>>()
  private readonly coldWaiters: Array<() => void> = []
  private coldInFlight = 0
  private lockSeq = 0
  private readonly now: () => number
  private readonly random: () => number
  private readonly maxCold: number
  private readonly lockMs: number
  private readonly waitMs: number

  constructor(
    private readonly redis: HotRedis,
    opts?: {
      now?: () => number
      random?: () => number
      maxCold?: number
      /** Lock TTL. The holder refreshes it until fill finishes. */
      lockMs?: number
      /** How long a waiter polls before giving up on a live lock. */
      waitMs?: number
    },
  ) {
    this.now = opts?.now ?? (() => Date.now())
    this.random = opts?.random ?? Math.random
    this.maxCold = opts?.maxCold ?? HOT_COLD_CONCURRENCY
    this.lockMs = opts?.lockMs ?? HOT_LOCK_MS
    this.waitMs = opts?.waitMs ?? HOT_WAIT_MS
  }

  async read<T>(opts: HotReadOptions<T>): Promise<T> {
    const key = this.dataKey(opts)
    const index = this.indexKey(opts)
    const cached = await this.readCached(key, this.genKey(opts))
    if (cached.state === 'fresh') return cached.data as T
    if (cached.state === 'stale') {
      this.refresh(key, index, opts)
      return cached.data as T
    }
    if (cached.state === 'down') return this.degraded(key, opts.load)
    return this.loadShared(key, index, opts)
  }

  async invalidate(scope: HotKeyScope): Promise<void> {
    const index = this.indexKey(scope)
    const gen = this.genKey(scope)
    try {
      await this.redis.incr(gen)
      const members = await this.redis.smembers(index)
      if (members.length > 0) await this.redis.del(...members)
      await this.redis.del(index)
    } catch {
      /* keys expire on their own */
    }
  }

  async invalidateMany(
    scope: { orgId: string; projectId: string },
    resources: readonly string[],
  ): Promise<void> {
    for (const resource of resources) {
      await this.invalidate({ ...scope, resource })
    }
  }

  private refresh<T>(
    key: string,
    index: string,
    opts: HotReadOptions<T>,
  ): void {
    if (this.inflight.has(key)) return
    void this.loadShared(key, index, opts).catch(() => {})
  }

  private async loadShared<T>(
    key: string,
    index: string,
    opts: HotReadOptions<T>,
  ): Promise<T> {
    const existing = this.inflight.get(key)
    if (existing) return existing as Promise<T>
    const pending = this.fill(key, index, opts)
    this.inflight.set(key, pending)
    try {
      return await pending
    } finally {
      if (this.inflight.get(key) === pending) this.inflight.delete(key)
    }
  }

  private async degraded<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key)
    if (existing) return existing as Promise<T>
    const pending = this.withColdLimit(load)
    this.inflight.set(key, pending)
    try {
      return await pending
    } finally {
      if (this.inflight.get(key) === pending) this.inflight.delete(key)
    }
  }

  private async fill<T>(
    key: string,
    index: string,
    opts: HotReadOptions<T>,
  ): Promise<T> {
    for (;;) {
      const lock = await this.tryLock(key)
      if (lock.state === 'down') return this.withColdLimit(opts.load)
      if (lock.state === 'busy') {
        const waited = await this.waitFresh(key, this.genKey(opts))
        if (waited === WAIT_LOCK_GONE) continue
        if (waited !== WAIT_TIMEOUT) return waited as T
        let held = false
        try {
          held = (await this.redis.get(this.lockKey(key))) != null
        } catch {
          return this.withColdLimit(opts.load)
        }
        if (!held) continue
        // The holder is still alive after the wait ceiling. Load without
        // taking that lock so this read cannot block forever.
        return this.withColdLimit(opts.load)
      }
      const stopRefresh = this.keepLock(key, lock.token)
      const genKey = this.genKey(opts)
      try {
        const cached = await this.readCached(key, genKey)
        if (cached.state === 'fresh') return cached.data as T
        if (cached.state === 'down') return this.withColdLimit(opts.load)
        return await this.fetchStore(key, index, opts)
      } finally {
        stopRefresh()
        await this.unlock(key, lock.token)
      }
    }
  }

  private async fetchStore<T>(
    key: string,
    index: string,
    opts: HotReadOptions<T>,
  ): Promise<T> {
    const genKey = this.genKey(opts)
    const seenGen = await this.currentGen(genKey)
    const data = await opts.load()
    const negative = opts.negative === true && data == null
    const { logical, redisTtl } = hotTtl(
      opts.signedTtlSec,
      this.random(),
      negative,
    )
    if (seenGen != null) {
      try {
        await this.store(key, index, genKey, seenGen, data, logical, redisTtl)
      } catch {
        /* loader succeeded; a Redis write failure still returns the cold value */
      }
    }
    return data
  }

  private async store(
    key: string,
    index: string,
    genKey: string,
    seenGen: string,
    data: unknown,
    logical: number,
    redisTtl: number,
  ): Promise<void> {
    const payload = JSON.stringify({
      exp: this.now() + logical * 1000,
      gen: Number(seenGen),
      data,
    })
    await this.redis.eval(
      STORE_IF_GEN_LUA,
      3,
      genKey,
      key,
      index,
      seenGen,
      payload,
      redisTtl,
      HOT_INDEX_TTL_SEC,
    )
  }

  private async currentGen(genKey: string): Promise<string | null> {
    try {
      return generationFromRedis(await this.redis.get(genKey))
    } catch {
      return null
    }
  }

  private async readCached(key: string, genKey: string): Promise<Cached> {
    let raw: string | null
    try {
      raw = await this.redis.get(key)
    } catch {
      return { state: 'down' }
    }
    if (!raw) return { state: 'miss' }
    const env = parseEnvelope(raw)
    if (!env) return { state: 'miss' }
    // Payload first, generation second. A bump between the two reads misses,
    // so a late store of an older envelope is not returned.
    const current = await this.currentGen(genKey)
    if (current == null || current !== env.gen) return { state: 'miss' }
    if (env.exp > this.now()) return { state: 'fresh', data: env.data }
    return { state: 'stale', data: env.data }
  }

  private async waitFresh(key: string, genKey: string): Promise<unknown> {
    const deadline = Date.now() + this.waitMs
    while (Date.now() < deadline) {
      await this.sleep(50)
      const cached = await this.readCached(key, genKey)
      if (cached.state === 'fresh') return cached.data
      if (cached.state === 'down') return WAIT_TIMEOUT
      try {
        const lock = await this.redis.get(this.lockKey(key))
        if (!lock) return WAIT_LOCK_GONE
      } catch {
        return WAIT_TIMEOUT
      }
    }
    return WAIT_TIMEOUT
  }

  private async tryLock(
    key: string,
  ): Promise<{ state: 'ok'; token: string } | { state: 'busy' } | { state: 'down' }> {
    const token = `${this.now().toString(36)}-${(this.lockSeq++).toString(36)}-${this.random().toString(36).slice(2)}`
    try {
      const res = await this.redis.set(
        this.lockKey(key),
        token,
        'PX',
        this.lockMs,
        'NX',
      )
      if (res === 'OK') return { state: 'ok', token }
      return { state: 'busy' }
    } catch {
      return { state: 'down' }
    }
  }

  private keepLock(key: string, token: string): () => void {
    const timer = setInterval(() => {
      void this.refreshLock(key, token)
    }, Math.max(20, Math.floor(this.lockMs / 3)))
    const handle = timer as { unref?: () => void }
    handle.unref?.()
    return () => clearInterval(timer)
  }

  private async refreshLock(key: string, token: string): Promise<void> {
    try {
      await this.redis.eval(
        REFRESH_LOCK_LUA,
        1,
        this.lockKey(key),
        token,
        String(this.lockMs),
      )
    } catch {
      /* the lock expires on its own if refresh keeps failing */
    }
  }

  private async unlock(key: string, token: string): Promise<void> {
    try {
      const cur = await this.redis.get(this.lockKey(key))
      if (cur === token) await this.redis.del(this.lockKey(key))
    } catch {
      /* lock expires on its own */
    }
  }

  private async withColdLimit<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquireCold()
    try {
      return await fn()
    } finally {
      this.releaseCold()
    }
  }

  private acquireCold(): Promise<void> {
    if (this.coldInFlight < this.maxCold) {
      this.coldInFlight += 1
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      this.coldWaiters.push(resolve)
    })
  }

  private releaseCold(): void {
    const next = this.coldWaiters.shift()
    if (next) {
      next()
      return
    }
    this.coldInFlight -= 1
  }

  private dataKey(opts: HotReadOptions<unknown>): string {
    const hash = createHash('sha256')
      .update(stable(opts.variant))
      .digest('hex')
      .slice(0, 32)
    if (opts.scope === 'user') {
      if (!opts.userId) throw new Error('user-scoped hot read requires userId')
      return `hot:${opts.orgId}:u:${opts.userId}:${opts.resource}:${hash}`
    }
    if (!opts.projectId) throw new Error('project-scoped hot read requires projectId')
    const user = opts.userId ? `:u:${opts.userId}` : ''
    return `hot:${opts.orgId}:${opts.projectId}${user}:${opts.resource}:${hash}`
  }

  private indexKey(opts: HotKeyScope): string {
    return `hotidx:${this.scopePrefix(opts)}:${opts.resource}`
  }

  private genKey(opts: HotKeyScope): string {
    return `hotgen:${this.scopePrefix(opts)}:${opts.resource}`
  }

  /** Index and generation share this prefix, including user-scoped notifications. */
  private scopePrefix(opts: HotKeyScope): string {
    if (opts.scope === 'user') {
      if (!opts.userId) throw new Error('user-scoped hot read requires userId')
      return `${opts.orgId}:u:${opts.userId}`
    }
    if (!opts.projectId) {
      throw new Error('project-scoped hot read requires projectId')
    }
    return `${opts.orgId}:${opts.projectId}`
  }

  private lockKey(dataKey: string): string {
    return `hotlock:${dataKey}`
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}
