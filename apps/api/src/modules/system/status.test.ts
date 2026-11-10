import { describe, expect, it } from 'vitest'
import { MemoryObjectStore } from '../../infra/object-store.js'
import {
  collectAdminSystemStatus,
  WORKER_HEARTBEAT_KEY,
  type SystemStatusDeps,
} from './status.js'

const NOW = 1_700_000_000_000

function deps(opts: {
  heartbeat?: string | null
  waiting?: number
  probe?: () => Promise<void>
  sql?: () => Promise<unknown>
  ping?: () => Promise<string>
  counts?: () => Promise<{ waiting: number; active: number; failed: number }>
  loadRecentJobs?: SystemStatusDeps['loadRecentJobs']
}): SystemStatusDeps {
  const redis = {
    ping: opts.ping ?? (async () => 'PONG'),
    get: async (key: string) =>
      key === WORKER_HEARTBEAT_KEY ? (opts.heartbeat ?? null) : null,
  }
  const objects = new MemoryObjectStore()
  if (opts.probe) objects.probe = opts.probe
  return {
    sql: (opts.sql ?? (async () => [])) as SystemStatusDeps['sql'],
    redis: redis as SystemStatusDeps['redis'],
    objects,
    jobQueue: {
      getJobCounts: opts.counts ?? (async () => ({
        waiting: opts.waiting ?? 0,
        active: 1,
        failed: 2,
      })),
    } as SystemStatusDeps['jobQueue'],
    loadRecentJobs: opts.loadRecentJobs,
    now: NOW,
  }
}

describe('collectAdminSystemStatus', () => {
  it('marks a fresh worker heartbeat ok and reports queue counts', async () => {
    const status = await collectAdminSystemStatus(
      deps({ heartbeat: String(NOW - 4_000), waiting: 0 }),
    )
    expect(status.components.map((c) => c.id)).toEqual([
      'postgres',
      'redis',
      'objectStore',
      'worker',
      'queue',
    ])
    expect(status.components.find((c) => c.id === 'worker')).toMatchObject({
      state: 'ok',
    })
    expect(status.components.find((c) => c.id === 'queue')).toMatchObject({
      state: 'ok',
      detail: '等待 0 · 执行中 1 · 失败 2',
    })
  })

  it('degrades a heartbeat between 15s and 30s', async () => {
    const status = await collectAdminSystemStatus(
      deps({ heartbeat: String(NOW - 20_000) }),
    )
    expect(status.components.find((c) => c.id === 'worker')?.state).toBe(
      'degraded',
    )
  })

  it('marks the queue degraded when the worker is down and jobs are waiting', async () => {
    const status = await collectAdminSystemStatus(
      deps({ heartbeat: String(NOW - 40_000), waiting: 3 }),
    )
    expect(status.components.find((c) => c.id === 'worker')?.state).toBe(
      'down',
    )
    const queue = status.components.find((c) => c.id === 'queue')
    expect(queue?.state).toBe('degraded')
    expect(queue?.detail).toContain('有任务在等 Worker')
  })

  it('reads worker performance from a JSON heartbeat', async () => {
    const status = await collectAdminSystemStatus(
      deps({
        heartbeat: JSON.stringify({
          t: NOW - 4_000,
          uptimeSec: 12,
          rssMb: 80.5,
          heapUsedMb: 40.2,
          eventLoopDelayMs: 1.5,
        }),
      }),
    )
    expect(status.components.find((c) => c.id === 'worker')?.state).toBe('ok')
    expect(status.performance.processes.find((p) => p.id === 'worker')).toMatchObject({
      state: 'ok',
      uptimeSec: 12,
      rssMb: 80.5,
      heapUsedMb: 40.2,
      eventLoopDelayMs: 1.5,
    })
    expect(status.performance.processes.find((p) => p.id === 'api')?.state).toBe('ok')
    expect(status.performance.hosts.find((h) => h.id === 'worker')?.cpuPercent).toBeNull()
  })

  it('reads worker host cpu and disk from the heartbeat', async () => {
    const status = await collectAdminSystemStatus(
      deps({
        heartbeat: JSON.stringify({
          t: NOW - 1_000,
          uptimeSec: 4,
          rssMb: 10,
          heapUsedMb: 5,
          eventLoopDelayMs: 1,
          cpuPercent: 12.5,
          diskUsedPercent: 40,
          diskFreeMb: 2048,
          diskTotalMb: 4096,
        }),
      }),
    )
    expect(status.performance.hosts.find((h) => h.id === 'worker')).toMatchObject({
      state: 'ok',
      cpuPercent: 12.5,
      disk: { usedPercent: 40, freeMb: 2048, totalMb: 4096 },
    })
  })

  it('summarizes finished jobs and leaves queue age empty when nothing is waiting', async () => {
    const status = await collectAdminSystemStatus(
      deps({
        heartbeat: String(NOW - 1_000),
        waiting: 0,
        loadRecentJobs: async () => [
          { status: 'succeeded', durationMs: 1_000 },
          { status: 'succeeded', durationMs: 3_000 },
          { status: 'failed', durationMs: 9_000 },
        ],
      }),
    )
    expect(status.performance.queueWaitMs).toBeNull()
    expect(status.performance.jobs).toMatchObject({
      succeeded: 2,
      failed: 1,
      p50: 3_000,
      p95: 9_000,
    })
  })

  it('keeps a numeric heartbeat for age and leaves worker numbers empty', async () => {
    const status = await collectAdminSystemStatus(
      deps({ heartbeat: String(NOW - 4_000) }),
    )
    expect(status.components.find((c) => c.id === 'worker')?.state).toBe('ok')
    expect(status.performance.processes.find((p) => p.id === 'worker')).toMatchObject({
      state: 'ok',
      uptimeSec: null,
      rssMb: null,
      heapUsedMb: null,
      eventLoopDelayMs: null,
    })
  })

  it('keeps the queue ok when the worker is down but nothing is waiting', async () => {
    const status = await collectAdminSystemStatus(
      deps({ heartbeat: null, waiting: 0 }),
    )
    expect(status.components.find((c) => c.id === 'worker')).toMatchObject({
      state: 'down',
      detail: '未收到心跳',
    })
    expect(status.performance.processes.find((p) => p.id === 'worker')).toMatchObject({
      state: 'down',
      rssMb: null,
    })
    expect(status.components.find((c) => c.id === 'queue')?.state).toBe('ok')
  })

  it('isolates a failed probe and strips connection strings', async () => {
    const status = await collectAdminSystemStatus(
      deps({
        heartbeat: String(NOW),
        probe: async () => {
          throw new Error('HeadBucket failed https://user:secret@store.example/bucket')
        },
        ping: async () => {
          throw new Error('connect redis://:secret@127.0.0.1:6379')
        },
      }),
    )
    const store = status.components.find((c) => c.id === 'objectStore')
    const redis = status.components.find((c) => c.id === 'redis')
    expect(store?.state).toBe('down')
    expect(redis?.state).toBe('down')
    expect(store?.detail).not.toContain('secret')
    expect(redis?.detail).not.toContain('secret')
    expect(status.components.find((c) => c.id === 'postgres')?.state).toBe('ok')
  })
})
