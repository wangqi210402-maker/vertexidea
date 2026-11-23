import type { AdminJobWindow } from '@vertexidea/shared'

const WINDOW_MS = 300_000

export const JOBS_FINISHED_KEY = 'jobs:finished'

export type FinishedJobTiming = {
  status: 'succeeded' | 'failed'
  durationMs: number
}

export type FinishedWindowWriteRedis = {
  zadd(key: string, score: number | string, member: string): Promise<unknown>
  zremrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<unknown>
}

export type FinishedWindowRedis = FinishedWindowWriteRedis & {
  zrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<string[]>
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  )
  return Math.round(sorted[index] ?? 0)
}

export function summarizeJobWindow(rows: FinishedJobTiming[]): AdminJobWindow {
  const durations = rows
    .map((row) => row.durationMs)
    .filter((ms) => Number.isFinite(ms) && ms >= 0)
    .sort((a, b) => a - b)
  return {
    windowSec: WINDOW_MS / 1000,
    succeeded: rows.filter((row) => row.status === 'succeeded').length,
    failed: rows.filter((row) => row.status === 'failed').length,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
  }
}

export function emptyJobWindow(): AdminJobWindow {
  return { windowSec: 300, succeeded: 0, failed: 0, p50: null, p95: null }
}

export function finishedJobMember(
  jobId: string,
  status: FinishedJobTiming['status'],
  durationMs: number,
): string {
  return `${jobId}|${status}|${durationMs}`
}

export function parseFinishedJobMember(member: string): FinishedJobTiming | null {
  const [jobId, status, rawDuration] = member.split('|')
  if (!jobId) return null
  if (status !== 'succeeded' && status !== 'failed') return null
  const durationMs = Number(rawDuration)
  if (!Number.isFinite(durationMs) || durationMs < 0) return null
  return { status, durationMs }
}

/** Record one terminal job. The member is stable per job, so a second write does not double-count. */
export async function rememberFinishedJob(
  redis: FinishedWindowWriteRedis,
  input: {
    jobId: string
    status: FinishedJobTiming['status']
    createdAt: Date
    finishedAt: Date
  },
): Promise<void> {
  const created = input.createdAt.getTime()
  const finished = input.finishedAt.getTime()
  if (!Number.isFinite(created) || !Number.isFinite(finished)) return
  const durationMs = Math.max(0, finished - created)
  try {
    await redis.zadd(
      JOBS_FINISHED_KEY,
      finished,
      finishedJobMember(input.jobId, input.status, durationMs),
    )
    await redis.zremrangebyscore(
      JOBS_FINISHED_KEY,
      '-inf',
      finished - WINDOW_MS,
    )
  } catch (err) {
    console.error(`[jobs] finished window ${input.jobId}`, err)
  }
}

/** Recent terminal jobs for the admin chart. The window lives in Redis. */
export async function loadRecentFinishedJobs(
  redis: FinishedWindowRedis,
  now: number,
): Promise<FinishedJobTiming[]> {
  const since = now - WINDOW_MS
  await redis.zremrangebyscore(JOBS_FINISHED_KEY, '-inf', since)
  const members = await redis.zrangebyscore(JOBS_FINISHED_KEY, since, now)
  return members.flatMap((member) => {
    const row = parseFinishedJobMember(member)
    return row ? [row] : []
  })
}
