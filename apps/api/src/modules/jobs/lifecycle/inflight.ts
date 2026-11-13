/**
 * In-flight job ids live in Redis. Postgres is written only when a job
 * actually becomes terminal — discovery never scans the jobs table.
 */

import {
  FAILED_BOOT_SCAN_LIMIT,
  INFLIGHT_GRACE_MS,
  INFLIGHT_SCAN_MS,
  type LifecycleAction,
  type QueuePresence,
} from './types.js'
import { deriveTruth } from './truth.js'

export type { QueuePresence }
export { FAILED_BOOT_SCAN_LIMIT, INFLIGHT_GRACE_MS, INFLIGHT_SCAN_MS }

export const JOBS_INFLIGHT_KEY = 'jobs:inflight'

/** @deprecated Use LifecycleAction from deriveTruth. Kept for transitional callers. */
export type ReconcileAction = 'settle' | 'skip' | 'release'

export function queuePresence(state: string | null | undefined): QueuePresence {
  switch (state) {
    case 'active':
    case 'waiting':
    case 'delayed':
    case 'paused':
    case 'failed':
    case 'completed':
      return state
    case 'waiting-children':
    case 'prioritized':
      return 'waiting'
    case null:
    case undefined:
      return 'missing'
    default:
      return 'other'
  }
}

/**
 * Legacy helper — maps only the old settle/skip/release matrix.
 * Prefer `deriveTruth` for demote / worker-down settle.
 */
export function reconcileAction(
  presence: QueuePresence,
  ageMs: number | null,
  graceMs: number = INFLIGHT_GRACE_MS,
): ReconcileAction {
  const truth = deriveTruth({
    pgStatus: 'queued',
    bullPresence: presence,
    ageMs,
    workerHeartbeatAgeMs: 0,
    live: null,
  }, graceMs)
  switch (truth.action) {
    case 'settle_failed':
      return 'settle'
    case 'requeue':
      // Old scan treated missing+grace as settle then caller requeued;
      // map requeue to settle so existing settle callback can branch on presence.
      return presence === 'missing' ? 'settle' : 'settle'
    case 'release':
      return 'release'
    default:
      return 'skip'
  }
}

type InflightRedis = {
  sadd(key: string, member: string): Promise<unknown>
  srem(key: string, member: string): Promise<unknown>
  sscan(
    key: string,
    cursor: string,
    countToken: 'COUNT',
    count: number,
  ): Promise<[string, string[]]>
}

export async function markInflight(
  redis: Pick<InflightRedis, 'sadd'>,
  jobId: string,
): Promise<void> {
  await redis.sadd(JOBS_INFLIGHT_KEY, jobId)
}

export async function clearInflight(
  redis: Pick<InflightRedis, 'srem'>,
  jobId: string,
): Promise<void> {
  await redis.srem(JOBS_INFLIGHT_KEY, jobId)
}

export async function listInflightIds(
  redis: Pick<InflightRedis, 'sscan'>,
): Promise<string[]> {
  const ids: string[] = []
  let cursor = '0'
  do {
    const [next, members] = await redis.sscan(
      JOBS_INFLIGHT_KEY,
      cursor,
      'COUNT',
      100,
    )
    cursor = next
    ids.push(...members)
  } while (cursor !== '0')
  return ids
}

/**
 * Legacy scan — settle/release only. New paths use `reconcileTick`.
 */
export async function scanInflight(deps: {
  redis: InflightRedis
  inspect: (
    jobId: string,
  ) => Promise<{ presence: QueuePresence; ageMs: number | null }>
  settle: (jobId: string, presence: QueuePresence) => Promise<void>
}): Promise<void> {
  const members = await listInflightIds(deps.redis)
  for (const jobId of members) {
    const info = await deps.inspect(jobId)
    const action = reconcileAction(info.presence, info.ageMs)
    if (action === 'skip') continue
    if (action === 'release') {
      await clearInflight(deps.redis, jobId)
      continue
    }
    await deps.settle(jobId, info.presence)
  }
}

export type { LifecycleAction }
