import { describe, expect, it } from 'vitest'
import {
  JOB_LIVE_TTL_SEC,
  applyLiveProgress,
  clearJobLive,
  jobLiveKey,
  mergeJobLive,
  overlayJobLive,
  readJobLives,
  setJobLive,
  type JobLiveRedis,
} from './job-live.js'

class MemoryLiveRedis implements JobLiveRedis {
  readonly hashes = new Map<string, Record<string, string>>()
  ttl: number | null = null

  async eval(
    _script: string,
    _numKeys: number,
    key: string,
    status: string | number,
    progress: string | number,
    ttl: string | number,
  ): Promise<number> {
    const current = this.hashes.get(key) ?? {}
    const merged = mergeJobLive(current, {
      status: String(status),
      progress: Number(progress),
    })
    this.hashes.set(key, {
      status: merged.status,
      progress: String(merged.progress),
    })
    this.ttl = Number(ttl)
    return merged.progress
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return { ...(this.hashes.get(key) ?? {}) }
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0
    for (const key of keys) {
      if (this.hashes.delete(key)) n += 1
    }
    return n
  }
}

describe('mergeJobLive', () => {
  it('keeps the higher progress and does not demote running', () => {
    expect(
      mergeJobLive({ status: 'running', progress: 40 }, { status: 'queued', progress: 10 }),
    ).toEqual({ status: 'running', progress: 40 })
    expect(
      mergeJobLive({ status: 'queued', progress: 5 }, { status: 'running', progress: 80 }),
    ).toEqual({ status: 'running', progress: 80 })
  })

  it('clamps progress into 0..100', () => {
    expect(mergeJobLive({}, { status: 'running', progress: 140.8 })).toEqual({
      status: 'running',
      progress: 100,
    })
    expect(mergeJobLive({}, { status: 'queued', progress: Number.NaN })).toEqual({
      status: 'queued',
      progress: 0,
    })
  })
})

describe('job live redis', () => {
  it('stores progress without moving it backwards, then drops the key', async () => {
    const redis = new MemoryLiveRedis()
    await setJobLive(redis, 'job_1', { status: 'running', progress: 30 })
    await setJobLive(redis, 'job_1', { status: 'running', progress: 10 })
    expect(redis.ttl).toBe(JOB_LIVE_TTL_SEC)
    expect(jobLiveKey('job_1')).toBe('jobs:live:job_1')

    const live = await readJobLives(redis, ['job_1', 'job_missing'])
    expect(live.get('job_1')).toEqual({ status: 'running', progress: 30 })
    expect(live.has('job_missing')).toBe(false)

    await clearJobLive(redis, 'job_1')
    expect((await readJobLives(redis, ['job_1'])).size).toBe(0)
  })
})

describe('overlayJobLive', () => {
  it('rewrites open rows and leaves a finished row and the input untouched', async () => {
    const redis = new MemoryLiveRedis()
    await setJobLive(redis, 'job_open', { status: 'running', progress: 45 })
    await setJobLive(redis, 'unit_open', { status: 'running', progress: 70 })
    const queued = {
      id: 'job_open',
      status: 'queued' as const,
      progress: 0,
      units: [{ id: 'unit_open', status: 'queued' as const, progress: 0 }],
    }
    const done = { id: 'job_done', status: 'succeeded' as const, progress: 100 }
    const page = [queued, done]

    const overlaid = await overlayJobLive(redis, page)

    expect(overlaid[0]).toMatchObject({ status: 'running', progress: 45 })
    expect(overlaid[0]?.units?.[0]).toMatchObject({ status: 'running', progress: 70 })
    expect(overlaid[1]).toBe(done)
    expect(queued.status).toBe('queued')
    expect(queued.progress).toBe(0)
    expect(queued.units[0]?.progress).toBe(0)
    expect(applyLiveProgress(done, { status: 'running', progress: 10 })).toBe(done)
  })
})
