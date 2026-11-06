import type { Redis } from 'ioredis'
import { VertexErrorCode } from '@vertexidea/shared'
import { quotaPrecheck } from '@vertexidea/shared/algo/server'

/**
 * Redis quota keys:
 *   quota:org:{orgId} HASH { balance, reserved }
 *   job:active:{orgId} STRING count
 *
 * Flow: reserve -> (work) -> commit | rollback
 * PG wallets remain durable authority; Redis is the hot-path gate.
 */

const LUA_RESERVE = `
local key = KEYS[1]
local cost = tonumber(ARGV[1])
local bal = tonumber(redis.call('HGET', key, 'balance') or '0')
local reserved = tonumber(redis.call('HGET', key, 'reserved') or '0')
local available = bal - reserved
if available < cost then
  return {0, bal, reserved, available}
end
redis.call('HINCRBY', key, 'reserved', cost)
return {1, bal, reserved + cost, available - cost}
`

const LUA_COMMIT = `
local key = KEYS[1]
local cost = tonumber(ARGV[1])
local reserved = tonumber(redis.call('HGET', key, 'reserved') or '0')
local bal = tonumber(redis.call('HGET', key, 'balance') or '0')
local newReserved = math.max(0, reserved - cost)
local newBal = math.max(0, bal - cost)
redis.call('HSET', key, 'reserved', newReserved, 'balance', newBal)
return {newBal, newReserved}
`

const LUA_ROLLBACK = `
local key = KEYS[1]
local cost = tonumber(ARGV[1])
local reserved = tonumber(redis.call('HGET', key, 'reserved') or '0')
local newReserved = math.max(0, reserved - cost)
redis.call('HSET', key, 'reserved', newReserved)
return {tonumber(redis.call('HGET', key, 'balance') or '0'), newReserved}
`

export type QuotaSnapshotRedis = {
  balance: number
  reserved: number
  available: number
}

export type ReserveResult =
  | { ok: true; snapshot: QuotaSnapshotRedis }
  | {
      ok: false
      code: typeof VertexErrorCode.QUOTA
      message: string
      details: {
        pointsBalance: number
        costPoints: number
        reserved: number
        available: number
      }
    }

function quotaKey(orgId: string): string {
  return `quota:org:${orgId}`
}

function activeJobsKey(orgId: string): string {
  return `job:active:${orgId}`
}

export async function syncQuotaBalance(
  redis: Redis,
  orgId: string,
  balance: number,
): Promise<void> {
  const key = quotaKey(orgId)
  await redis.hset(key, 'balance', String(Math.max(0, Math.floor(balance))))
  const reserved = await redis.hget(key, 'reserved')
  if (reserved == null) await redis.hset(key, 'reserved', '0')
}

export async function getQuotaSnapshot(
  redis: Redis,
  orgId: string,
): Promise<QuotaSnapshotRedis> {
  const raw = await redis.hmget(quotaKey(orgId), 'balance', 'reserved')
  const balance = Number(raw[0] ?? 0)
  const reserved = Number(raw[1] ?? 0)
  return {
    balance,
    reserved,
    available: balance - reserved,
  }
}

export async function reserveQuota(
  redis: Redis,
  orgId: string,
  costPoints: number,
  options?: { maxActiveJobs?: number },
): Promise<ReserveResult> {
  const cost = Math.max(0, Math.floor(costPoints))

  if (options?.maxActiveJobs != null) {
    const active = Number((await redis.get(activeJobsKey(orgId))) ?? 0)
    const pre = quotaPrecheck(
      {
        pointsBalance: Number.MAX_SAFE_INTEGER,
        maxActiveJobs: options.maxActiveJobs,
        activeJobCount: active,
      },
      { costPoints: 0, checkActiveJobs: true },
    )
    if (!pre.ok) {
      const snap = await getQuotaSnapshot(redis, orgId)
      return {
        ok: false,
        code: VertexErrorCode.QUOTA,
        message: pre.message,
        details: {
          pointsBalance: snap.available,
          costPoints: cost,
          reserved: snap.reserved,
          available: snap.available,
        },
      }
    }
  }

  const result = (await redis.eval(
    LUA_RESERVE,
    1,
    quotaKey(orgId),
    String(cost),
  )) as [number, number, number, number]

  if (result[0] !== 1) {
    return {
      ok: false,
      code: VertexErrorCode.QUOTA,
      message: 'Insufficient points',
      details: {
        pointsBalance: result[1],
        costPoints: cost,
        reserved: result[2],
        available: result[3],
      },
    }
  }

  if (options?.maxActiveJobs != null) {
    await redis.incr(activeJobsKey(orgId))
  }

  return {
    ok: true,
    snapshot: {
      balance: result[1],
      reserved: result[2],
      available: result[3],
    },
  }
}

export async function commitQuota(
  redis: Redis,
  orgId: string,
  costPoints: number,
  options?: { releaseActiveJob?: boolean },
): Promise<QuotaSnapshotRedis> {
  const cost = Math.max(0, Math.floor(costPoints))
  const result = (await redis.eval(
    LUA_COMMIT,
    1,
    quotaKey(orgId),
    String(cost),
  )) as [number, number]
  if (options?.releaseActiveJob) {
    const n = await redis.decr(activeJobsKey(orgId))
    if (n < 0) await redis.set(activeJobsKey(orgId), '0')
  }
  return {
    balance: result[0],
    reserved: result[1],
    available: result[0] - result[1],
  }
}

export async function rollbackQuota(
  redis: Redis,
  orgId: string,
  costPoints: number,
  options?: { releaseActiveJob?: boolean },
): Promise<QuotaSnapshotRedis> {
  const cost = Math.max(0, Math.floor(costPoints))
  const result = (await redis.eval(
    LUA_ROLLBACK,
    1,
    quotaKey(orgId),
    String(cost),
  )) as [number, number]
  if (options?.releaseActiveJob) {
    const n = await redis.decr(activeJobsKey(orgId))
    if (n < 0) await redis.set(activeJobsKey(orgId), '0')
  }
  return {
    balance: result[0],
    reserved: result[1],
    available: result[0] - result[1],
  }
}
