import type {
  AdminDiskSample,
  AdminHostSample,
  AdminJobWindow,
  AdminProcessSample,
  AdminRequestWindow,
  AdminSystemComponent,
  AdminSystemStatus,
} from '@vertexidea/shared'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type postgres from 'postgres'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { pingPg } from '../../infra/pg.js'
import { pingRedis } from '../../infra/redis.js'
import type { Db } from '../../infra/pg.js'
import type { JobQueuePayload } from '../jobs/job-service.js'
import { readDisk } from './host-sample.js'
import {
  emptyJobWindow,
  loadRecentFinishedJobs,
  summarizeJobWindow,
  type FinishedJobTiming,
} from './job-window.js'
import {
  parseWorkerHeartbeat,
  readProcessSample,
  WORKER_HEARTBEAT_KEY,
  type ProcessSampleNumbers,
  type WorkerHostNumbers,
} from './process-sample.js'
import { oldestWaitingMs } from './queue-wait.js'
import { summarizeRequests } from './request-window.js'
import {
  latestApiHostSample,
  loadStatusSeries,
} from './status-history.js'

export { WORKER_HEARTBEAT_KEY }

export const WORKER_HEARTBEAT_INTERVAL_MS = 10_000

const WORKER_OK_MS = 15_000
/** Aligned with `lifecycle` WORKER_DOWN_HEARTBEAT_MS. */
export const WORKER_DEGRADED_MS = 30_000
const OBJECT_STORE_TIMEOUT_MS = 3_000

export type SystemStatusDeps = {
  sql: ReturnType<typeof postgres>
  redis: Redis
  objects: ObjectStorePort
  jobQueue: Queue<JobQueuePayload>
  db?: Db
  loadRecentJobs?: (now: number) => Promise<FinishedJobTiming[]>
  now?: number
}

type Measured<T> =
  | { ok: true; latencyMs: number; value: T }
  | { ok: false; latencyMs: number; message: string }

async function measure<T>(run: () => Promise<T>): Promise<Measured<T>> {
  const started = Date.now()
  try {
    const value = await run()
    return { ok: true, latencyMs: Date.now() - started, value }
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : '检查失败',
    }
  }
}

function withTimeout<T>(run: () => Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('检查超时')), ms)
    run().then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err: unknown) => {
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error('检查失败'))
      },
    )
  })
}

function publicDetail(message: string): string {
  return message
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '…')
    .replace(/(?:password|secret|token|key)\s*[=:]\s*\S+/gi, '…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

function down(
  id: AdminSystemComponent['id'],
  label: string,
  latencyMs: number,
  detail: string,
): AdminSystemComponent {
  return { id, label, state: 'down', latencyMs, detail }
}

export async function collectAdminSystemStatus(
  deps: SystemStatusDeps,
): Promise<AdminSystemStatus> {
  const now = deps.now ?? Date.now()
  const [pg, redisPing, store, beat, counts] = await Promise.all([
    measure(() => pingPg(deps.sql)),
    measure(() => pingRedis(deps.redis)),
    measure(() =>
      withTimeout(() => deps.objects.probe(), OBJECT_STORE_TIMEOUT_MS),
    ),
    measure(async () => {
      const raw = await deps.redis.get(WORKER_HEARTBEAT_KEY)
      if (!raw) return null
      return parseWorkerHeartbeat(raw)
    }),
    measure(() =>
      deps.jobQueue.getJobCounts('waiting', 'active', 'failed'),
    ),
  ])

  const postgres: AdminSystemComponent = pg.ok
    ? {
        id: 'postgres',
        label: 'PostgreSQL',
        state: 'ok',
        latencyMs: pg.latencyMs,
        detail: '可连接',
      }
    : down('postgres', 'PostgreSQL', pg.latencyMs, publicDetail(pg.message))

  const redis: AdminSystemComponent = redisPing.ok
    ? {
        id: 'redis',
        label: 'Redis',
        state: 'ok',
        latencyMs: redisPing.latencyMs,
        detail: '可连接',
      }
    : down('redis', 'Redis', redisPing.latencyMs, publicDetail(redisPing.message))

  const objectStore: AdminSystemComponent = store.ok
    ? {
        id: 'objectStore',
        label: '对象存储',
        state: 'ok',
        latencyMs: store.latencyMs,
        detail: '存储桶可访问',
      }
    : down('objectStore', '对象存储', store.latencyMs, publicDetail(store.message))

  let worker: AdminSystemComponent
  if (!beat.ok) {
    worker = down('worker', '任务 Worker', beat.latencyMs, '读不到心跳')
  } else if (beat.value == null) {
    worker = down('worker', '任务 Worker', beat.latencyMs, '未收到心跳')
  } else {
    const ageMs = Math.max(0, now - beat.value.at)
    if (ageMs <= WORKER_OK_MS) {
      worker = {
        id: 'worker',
        label: '任务 Worker',
        state: 'ok',
        latencyMs: beat.latencyMs,
        detail: `心跳 ${ageMs} ms 前`,
      }
    } else if (ageMs <= WORKER_DEGRADED_MS) {
      worker = {
        id: 'worker',
        label: '任务 Worker',
        state: 'degraded',
        latencyMs: beat.latencyMs,
        detail: `心跳偏旧（${ageMs} ms 前）`,
      }
    } else {
      worker = down(
        'worker',
        '任务 Worker',
        beat.latencyMs,
        `心跳过期（${ageMs} ms 前）`,
      )
    }
  }

  let queueWaitMs: number | null = null
  const waitingCount = counts.ok ? (counts.value.waiting ?? 0) : 0
  if (counts.ok && waitingCount > 0) {
    try {
      queueWaitMs = await oldestWaitingMs(deps.jobQueue, now)
    } catch {
      queueWaitMs = null
    }
  }

  let queue: AdminSystemComponent
  if (!counts.ok) {
    queue = down(
      'queue',
      '任务队列',
      counts.latencyMs,
      publicDetail(counts.message),
    )
  } else {
    const active = counts.value.active ?? 0
    const failed = counts.value.failed ?? 0
    const summary = `等待 ${waitingCount} · 执行中 ${active} · 失败 ${failed}`
    const age =
      queueWaitMs == null ? '' : ` · 最老等待 ${formatAge(queueWaitMs)}`
    const stalled = worker.state === 'down' && waitingCount > 0
    queue = {
      id: 'queue',
      label: '任务队列',
      state: stalled ? 'degraded' : 'ok',
      latencyMs: counts.latencyMs,
      detail: stalled ? `${summary}${age}。有任务在等 Worker` : `${summary}${age}`,
    }
  }

  const workerSample = beat.ok ? (beat.value?.sample ?? null) : null
  const workerHost = beat.ok ? (beat.value?.host ?? null) : null
  const apiHost = await apiHostSample()
  const series = await loadStatusSeries(deps.redis, now).catch(() => ({
    historyLive: [],
    history: [],
    historyDay: [],
  }))

  return {
    checkedAt: new Date(now).toISOString(),
    components: [postgres, redis, objectStore, worker, queue],
    performance: {
      processes: [apiProcess(), workerProcess(worker.state, workerSample)],
      requests: requestWindow(now),
      hosts: [
        {
          id: 'api',
          label: 'API 主机',
          state: 'ok',
          cpuPercent: apiHost.cpuPercent,
          disk: apiHost.disk,
        },
        hostFromWorker(worker.state, workerHost),
      ],
      queueWaitMs,
      jobs: await jobWindow(deps, now),
      historyLive: series.historyLive,
      history: series.history,
      historyDay: series.historyDay,
    },
  }
}

async function apiHostSample(): Promise<{
  cpuPercent: number | null
  disk: AdminDiskSample | null
}> {
  const latest = latestApiHostSample()
  if (latest.disk) return latest
  try {
    return { cpuPercent: latest.cpuPercent, disk: await readDisk() }
  } catch {
    return { cpuPercent: latest.cpuPercent, disk: null }
  }
}

function hostFromWorker(
  state: AdminSystemComponent['state'],
  host: WorkerHostNumbers | null,
): AdminHostSample {
  const disk =
    host &&
    (host.diskUsedPercent != null ||
      host.diskFreeMb != null ||
      host.diskTotalMb != null)
      ? {
          usedPercent: host.diskUsedPercent,
          freeMb: host.diskFreeMb,
          totalMb: host.diskTotalMb,
        }
      : null
  return {
    id: 'worker',
    label: 'Worker 主机',
    state: state === 'down' ? 'down' : 'ok',
    cpuPercent: host?.cpuPercent ?? null,
    disk,
  }
}

async function jobWindow(
  deps: SystemStatusDeps,
  now: number,
): Promise<AdminJobWindow> {
  try {
    if (deps.loadRecentJobs) {
      return summarizeJobWindow(await deps.loadRecentJobs(now))
    }
    if (deps.db) {
      return summarizeJobWindow(await loadRecentFinishedJobs(deps.db, now))
    }
  } catch {
    return emptyJobWindow()
  }
  return emptyJobWindow()
}

function formatAge(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000))
  if (sec < 60) return `${sec} 秒`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} 分`
  const hours = Math.floor(min / 60)
  return `${hours} 小时 ${min % 60} 分`
}

function apiProcess(): AdminProcessSample {
  try {
    return toProcess('api', 'API 进程', 'ok', readProcessSample())
  } catch {
    return toProcess('api', 'API 进程', 'down', null)
  }
}

function workerProcess(
  state: AdminSystemComponent['state'],
  sample: ProcessSampleNumbers | null,
): AdminProcessSample {
  return toProcess(
    'worker',
    '任务 Worker',
    state === 'down' ? 'down' : 'ok',
    sample,
  )
}

function toProcess(
  id: AdminProcessSample['id'],
  label: string,
  state: AdminProcessSample['state'],
  sample: ProcessSampleNumbers | null,
): AdminProcessSample {
  return {
    id,
    label,
    state,
    uptimeSec: sample?.uptimeSec ?? null,
    rssMb: sample?.rssMb ?? null,
    heapUsedMb: sample?.heapUsedMb ?? null,
    eventLoopDelayMs: sample?.eventLoopDelayMs ?? null,
  }
}

function requestWindow(now: number): AdminRequestWindow {
  try {
    return summarizeRequests(now)
  } catch {
    return {
      windowSec: 300,
      count: 0,
      errorCount: 0,
      errorRate: 0,
      p50: null,
      p95: null,
    }
  }
}
