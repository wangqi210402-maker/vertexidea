/**
 * In-flight job ids live in Redis. Postgres is written only when a job
 * actually becomes terminal — discovery never scans the jobs table.
 */

export const JOBS_INFLIGHT_KEY = 'jobs:inflight'

/** Missing queue jobs younger than this are still between insert and enqueue. */
export const INFLIGHT_GRACE_MS = 60_000

export const INFLIGHT_SCAN_MS = 30_000

/** How many already-failed BullMQ jobs to settle once at worker boot. */
export const FAILED_BOOT_SCAN_LIMIT = 200

export type QueuePresence =
  | 'active'
  | 'waiting'
  | 'delayed'
  | 'paused'
  | 'failed'
  | 'completed'
  | 'missing'
  | 'other'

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
 * Decide from Redis/Bull state only.
 * `ageMs === null` on a missing job means there is no active row to fail.
 */
export function reconcileAction(
  presence: QueuePresence,
  ageMs: number | null,
  graceMs: number = INFLIGHT_GRACE_MS,
): ReconcileAction {
  if (
    presence === 'active' ||
    presence === 'waiting' ||
    presence === 'delayed' ||
    presence === 'paused'
  ) {
    return 'skip'
  }
  if (presence === 'failed' || presence === 'completed') return 'settle'
  if (presence === 'missing') {
    if (ageMs == null) return 'release'
    if (ageMs >= graceMs) return 'settle'
    return 'skip'
  }
  return 'skip'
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

export async function scanInflight(deps: {
  redis: InflightRedis
  inspect: (
    jobId: string,
  ) => Promise<{ presence: QueuePresence; ageMs: number | null }>
  settle: (jobId: string, presence: QueuePresence) => Promise<void>
}): Promise<void> {
  let cursor = '0'
  do {
    const [next, members] = await deps.redis.sscan(
      JOBS_INFLIGHT_KEY,
      cursor,
      'COUNT',
      100,
    )
    cursor = next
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
  } while (cursor !== '0')
}
