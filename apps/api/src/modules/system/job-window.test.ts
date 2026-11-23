import { describe, expect, it } from 'vitest'
import {
  JOBS_FINISHED_KEY,
  loadRecentFinishedJobs,
  rememberFinishedJob,
  type FinishedWindowRedis,
} from './job-window.js'

class MemoryFinishedRedis implements FinishedWindowRedis {
  readonly scores = new Map<string, number>()

  async zadd(key: string, score: number | string, member: string): Promise<number> {
    expect(key).toBe(JOBS_FINISHED_KEY)
    this.scores.set(member, Number(score))
    return 1
  }

  async zremrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number> {
    expect(key).toBe(JOBS_FINISHED_KEY)
    const upper = max === '-inf' ? Number.NEGATIVE_INFINITY : Number(max)
    let removed = 0
    for (const [member, score] of this.scores) {
      if (score <= upper && (min === '-inf' || score >= Number(min))) {
        this.scores.delete(member)
        removed += 1
      }
    }
    return removed
  }

  async zrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<string[]> {
    expect(key).toBe(JOBS_FINISHED_KEY)
    const lower = Number(min)
    const upper = Number(max)
    return [...this.scores.entries()]
      .filter(([, score]) => score >= lower && score <= upper)
      .map(([member]) => member)
  }
}

describe('finished job window', () => {
  it('keeps one row per job and drops entries outside five minutes', async () => {
    const redis = new MemoryFinishedRedis()
    const finished = new Date('2026-11-23T07:32:00.000Z')
    await rememberFinishedJob(redis, {
      jobId: 'job_new',
      status: 'succeeded',
      createdAt: new Date(finished.getTime() - 48_000),
      finishedAt: finished,
    })
    await rememberFinishedJob(redis, {
      jobId: 'job_new',
      status: 'succeeded',
      createdAt: new Date(finished.getTime() - 48_000),
      finishedAt: finished,
    })
    await rememberFinishedJob(redis, {
      jobId: 'job_old',
      status: 'failed',
      createdAt: new Date(finished.getTime() - 400_000),
      finishedAt: new Date(finished.getTime() - 301_000),
    })

    const rows = await loadRecentFinishedJobs(redis, finished.getTime())
    expect(rows).toEqual([{ status: 'succeeded', durationMs: 48_000 }])
  })
})
