/**
 * In-flight job status and progress. Postgres keeps the row at `queued`
 * until the job actually finishes; readers overlay this hash on the way out
 * so a cached list snapshot stays valid while progress moves.
 *
 * The Lua body must stay aligned with `mergeJobLive`.
 */

import type { JobLive, JobLiveStatus } from './types.js'

export type { JobLive, JobLiveStatus }

export const JOB_LIVE_TTL_SEC = 24 * 60 * 60

export type JobLiveRedis = {
  eval(
    script: string,
    numKeys: number,
    ...args: (string | number)[]
  ): Promise<unknown>
  hgetall(key: string): Promise<Record<string, string>>
  del(...keys: string[]): Promise<unknown>
}

const SET_JOB_LIVE_LUA = `
local prevStatus = redis.call('HGET', KEYS[1], 'status')
local prevProgress = tonumber(redis.call('HGET', KEYS[1], 'progress')) or 0
local nextStatus = ARGV[1]
local nextProgress = tonumber(ARGV[2]) or 0
if prevProgress < 0 then prevProgress = 0 end
if prevProgress > 100 then prevProgress = 100 end
if nextProgress < 0 then nextProgress = 0 end
if nextProgress > 100 then nextProgress = 100 end
prevProgress = math.floor(prevProgress)
nextProgress = math.floor(nextProgress)
if nextProgress < prevProgress then nextProgress = prevProgress end
if prevStatus == 'running' or nextStatus == 'running' then
  nextStatus = 'running'
else
  nextStatus = 'queued'
end
redis.call('HSET', KEYS[1], 'status', nextStatus, 'progress', tostring(nextProgress))
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
return nextProgress
`

/** Refresh liveness only. Does not create a status or move progress. */
const TOUCH_JOB_BEAT_LUA = `
redis.call('HSET', KEYS[1], 'beatAt', ARGV[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
return 1
`

export function jobLiveKey(jobId: string): string {
  return `jobs:live:${jobId}`
}

export function clampJobProgress(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, Math.trunc(n)))
}

/** Durable rows win. Live state only covers jobs Postgres still has open. */
export function isDurableJobStatus(status: string): boolean {
  return status !== 'queued' && status !== 'running'
}

export function mergeJobLive(
  current: { status?: string | null; progress?: unknown },
  next: { status: string; progress: number },
): JobLive {
  const progress = Math.max(
    clampJobProgress(current.progress),
    clampJobProgress(next.progress),
  )
  const status: JobLiveStatus =
    current.status === 'running' || next.status === 'running'
      ? 'running'
      : 'queued'
  return { status, progress }
}

export async function setJobLive(
  redis: Pick<JobLiveRedis, 'eval'>,
  jobId: string,
  next: { status: JobLiveStatus; progress: number },
): Promise<void> {
  await redis.eval(
    SET_JOB_LIVE_LUA,
    1,
    jobLiveKey(jobId),
    next.status,
    String(clampJobProgress(next.progress)),
    String(JOB_LIVE_TTL_SEC),
  )
}

export async function touchJobBeat(
  redis: Pick<JobLiveRedis, 'eval'>,
  jobId: string,
  now = Date.now(),
): Promise<void> {
  try {
    await redis.eval(
      TOUCH_JOB_BEAT_LUA,
      1,
      jobLiveKey(jobId),
      String(now),
      String(JOB_LIVE_TTL_SEC),
    )
  } catch (err) {
    console.error(`[jobs] live beat ${jobId}`, err)
  }
}

export async function rememberJobLive(
  redis: Pick<JobLiveRedis, 'eval'>,
  jobId: string,
  next: { status: JobLiveStatus; progress: number },
): Promise<void> {
  try {
    await setJobLive(redis, jobId, next)
  } catch (err) {
    console.error(`[jobs] live progress ${jobId}`, err)
  }
}

export async function readJobLives(
  redis: Pick<JobLiveRedis, 'hgetall'>,
  jobIds: readonly string[],
): Promise<Map<string, JobLive>> {
  const unique = [...new Set(jobIds.filter((id) => id.length > 0))]
  const out = new Map<string, JobLive>()
  if (unique.length === 0) return out
  const rows = await Promise.all(
    unique.map(async (id) => [id, await redis.hgetall(jobLiveKey(id))] as const),
  )
  for (const [id, hash] of rows) {
    if (!hash || (hash.status !== 'queued' && hash.status !== 'running')) continue
    const beatAt = Number(hash.beatAt)
    out.set(id, {
      status: hash.status,
      progress: clampJobProgress(hash.progress),
      ...(Number.isFinite(beatAt) ? { beatAt } : {}),
    })
  }
  return out
}

export async function clearJobLive(
  redis: Partial<Pick<JobLiveRedis, 'del'>>,
  ...jobIds: string[]
): Promise<void> {
  if (typeof redis.del !== 'function') return
  const keys = [...new Set(jobIds.filter((id) => id.length > 0))].map(jobLiveKey)
  if (keys.length === 0) return
  await redis.del(...keys)
}

export async function forgetJobLive(
  redis: Partial<Pick<JobLiveRedis, 'del'>>,
  ...jobIds: string[]
): Promise<void> {
  try {
    await clearJobLive(redis, ...jobIds)
  } catch (err) {
    console.error(`[jobs] live clear ${jobIds.join(',')}`, err)
  }
}

export function applyLiveProgress<T extends { status: string; progress: number }>(
  row: T,
  live: JobLive | null | undefined,
): T {
  if (!live || isDurableJobStatus(row.status)) return row
  if (row.status === live.status && row.progress === live.progress) return row
  return { ...row, status: live.status, progress: live.progress }
}

type OverlayJob = {
  id: string
  status: string
  progress: number
  units?: ReadonlyArray<{ id: string; status: string; progress: number }>
}

/**
 * Copy live status onto non-terminal rows. Does not mutate `jobs`, so a hot
 * cache can keep the Postgres snapshot.
 */
export async function overlayJobLive<T extends OverlayJob>(
  redis: Pick<JobLiveRedis, 'hgetall'>,
  jobs: readonly T[],
): Promise<T[]> {
  const ids: string[] = []
  for (const job of jobs) {
    if (!isDurableJobStatus(job.status)) ids.push(job.id)
    for (const unit of job.units ?? []) {
      if (!isDurableJobStatus(unit.status)) ids.push(unit.id)
    }
  }
  if (ids.length === 0) return [...jobs]
  const live = await readJobLives(redis, ids)
  return jobs.map((job) => {
    const next = applyLiveProgress(job, live.get(job.id))
    if (!job.units?.length) return next
    let changed = next !== job
    const units = job.units.map((unit) => {
      const overlaid = applyLiveProgress(unit, live.get(unit.id))
      if (overlaid !== unit) changed = true
      return overlaid
    })
    if (!changed) return next
    return { ...next, units }
  })
}
