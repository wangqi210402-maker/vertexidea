import { describe, expect, it, vi } from 'vitest'
import {
  INFLIGHT_GRACE_MS,
  JOBS_INFLIGHT_KEY,
  reconcileAction,
  scanInflight,
} from './inflight.js'

describe('reconcileAction', () => {
  it('leaves live queue states alone', () => {
    for (const presence of ['active', 'waiting', 'delayed', 'paused'] as const) {
      expect(reconcileAction(presence, null)).toBe('skip')
      expect(reconcileAction(presence, INFLIGHT_GRACE_MS + 1)).toBe('skip')
    }
  })

  it('settles failed or completed queue jobs', () => {
    expect(reconcileAction('failed', null)).toBe('settle')
    expect(reconcileAction('completed', 0)).toBe('settle')
  })

  it('waits out a missing job inside the grace window', () => {
    expect(reconcileAction('missing', INFLIGHT_GRACE_MS - 1)).toBe('skip')
    expect(reconcileAction('missing', INFLIGHT_GRACE_MS)).toBe('settle')
  })

  it('drops a missing id that has no active row', () => {
    expect(reconcileAction('missing', null)).toBe('release')
  })

  it('does not settle an unknown queue state', () => {
    expect(reconcileAction('other', INFLIGHT_GRACE_MS)).toBe('skip')
  })
})

describe('scanInflight', () => {
  it('settles failed members and skips active ones', async () => {
    const settled: string[] = []
    const released: string[] = []
    const redis = {
      async sscan() {
        return ['0', ['job_active', 'job_failed']] as [string, string[]]
      },
      async srem(_key: string, member: string) {
        released.push(member)
        return 1
      },
      async sadd() {
        return 1
      },
    }
    await scanInflight({
      redis,
      inspect: async (jobId) =>
        jobId === 'job_active'
          ? { presence: 'active', ageMs: null }
          : { presence: 'failed', ageMs: null },
      settle: async (jobId) => {
        settled.push(jobId)
      },
    })
    expect(settled).toEqual(['job_failed'])
    expect(released).toEqual([])
    expect(JOBS_INFLIGHT_KEY).toBe('jobs:inflight')
  })

  it('removes a missing id with no row and does not settle it', async () => {
    const settled: string[] = []
    const released: string[] = []
    await scanInflight({
      redis: {
        async sscan() {
          return ['0', ['job_gone']] as [string, string[]]
        },
        async srem(_key: string, member: string) {
          released.push(member)
          return 1
        },
        async sadd() {
          return 1
        },
      },
      inspect: async () => ({ presence: 'missing', ageMs: null }),
      settle: async (jobId) => {
        settled.push(jobId)
      },
    })
    expect(settled).toEqual([])
    expect(released).toEqual(['job_gone'])
  })

  it('does not query members that are still active', async () => {
    const inspect = vi.fn(async () => ({
      presence: 'active' as const,
      ageMs: null,
    }))
    await scanInflight({
      redis: {
        async sscan() {
          return ['0', ['job_live']] as [string, string[]]
        },
        async srem() {
          return 1
        },
        async sadd() {
          return 1
        },
      },
      inspect,
      settle: async () => {
        throw new Error('should not settle')
      },
    })
    expect(inspect).toHaveBeenCalledTimes(1)
  })
})
