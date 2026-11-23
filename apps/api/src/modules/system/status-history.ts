import type { AdminStatusHistoryPoint } from '@vertexidea/shared'
import type { Queue } from 'bullmq'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import type { JobQueuePayload } from '../jobs/job-service.js'
import { readDisk, readHostCpuPercent } from './host-sample.js'
import {
  parseWorkerHeartbeat,
  WORKER_HEARTBEAT_KEY,
} from './process-sample.js'
import { loadRecentFinishedJobs, summarizeJobWindow } from './job-window.js'
import { oldestWaitingMs } from './queue-wait.js'
import { summarizeRequests } from './request-window.js'

export const SYSTEM_HISTORY_KEY = 'vertex:system:history'
export const HISTORY_RETENTION_MS = 24 * 60 * 60 * 1000
export const HISTORY_SAMPLE_MS = 15_000
export const HISTORY_MAX_POINTS =
  Math.ceil(HISTORY_RETENTION_MS / HISTORY_SAMPLE_MS) + 4
const HISTORY_INTERVAL_MS = HISTORY_SAMPLE_MS
const FIRST_SAMPLE_MS = 1_000
const LIVE_SAMPLE_MS = 2_000
const LIVE_MS = 2 * 60 * 1000
const LIVE_MAX_POINTS = Math.ceil(LIVE_MS / LIVE_SAMPLE_MS) + 4
const RECENT_MS = 5 * 60 * 1000
const DAY_BUCKET_MS = 5 * 60 * 1000

type HistoryPoint = Omit<AdminStatusHistoryPoint, 'at'> & { at: number }

export type StatusHistoryDeps = {
  db: Db
  redis: Redis
  objects: ObjectStorePort
  jobQueue: Queue<JobQueuePayload>
}

let points: HistoryPoint[] = []
let livePoints: HistoryPoint[] = []
let lastStoredAt = 0
let latestCpu: number | null = null
let latestDisk: Awaited<ReturnType<typeof readDisk>> | null = null
let liveTimer: ReturnType<typeof setInterval> | null = null
let firstTimer: ReturnType<typeof setTimeout> | null = null

export function latestApiHostSample(): {
  cpuPercent: number | null
  disk: Awaited<ReturnType<typeof readDisk>> | null
} {
  return { cpuPercent: latestCpu, disk: latestDisk }
}

export function trimHistoryPoints(
  input: HistoryPoint[],
  now: number,
  windowMs = HISTORY_RETENTION_MS,
  maxPoints = HISTORY_MAX_POINTS,
): HistoryPoint[] {
  const cutoff = now - windowMs
  const fresh = input
    .filter((point) => point.at >= cutoff)
    .sort((a, b) => a.at - b.at)
  if (fresh.length <= maxPoints) return fresh
  return fresh.slice(fresh.length - maxPoints)
}

function numeric(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function average(values: Array<number | null>): number | null {
  const present = values.filter(numeric)
  if (present.length === 0) return null
  const total = present.reduce((sum, value) => sum + value, 0)
  return Math.round((total / present.length) * 10) / 10
}

function maximum(values: Array<number | null>): number | null {
  const present = values.filter(numeric)
  if (present.length === 0) return null
  return Math.max(...present)
}

function lastNumber(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i] ?? null
    if (numeric(value)) return value
  }
  return null
}

/** Five-minute buckets. CPU and disk are averages; queue and latency keep the peak. */
export function bucketStatusHistory(
  input: HistoryPoint[],
  bucketMs = DAY_BUCKET_MS,
): HistoryPoint[] {
  const buckets = new Map<number, HistoryPoint[]>()
  for (const point of input) {
    const at = Math.floor(point.at / bucketMs) * bucketMs
    const list = buckets.get(at)
    if (list) list.push(point)
    else buckets.set(at, [point])
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([at, rows]) => ({
      at,
      cpuPercent: average(rows.map((row) => row.cpuPercent)),
      workerCpuPercent: average(rows.map((row) => row.workerCpuPercent ?? null)),
      diskUsedPercent: average(rows.map((row) => row.diskUsedPercent)),
      apiRssMb: average(rows.map((row) => row.apiRssMb ?? null)),
      workerRssMb: average(rows.map((row) => row.workerRssMb ?? null)),
      queueWaiting: maximum(rows.map((row) => row.queueWaiting)),
      queueDelayed: maximum(rows.map((row) => row.queueDelayed ?? null)),
      oldestWaitMs: maximum(rows.map((row) => row.oldestWaitMs)),
      concurrencyActive: maximum(rows.map((row) => row.concurrencyActive ?? null)),
      concurrencyLimit: lastNumber(rows.map((row) => row.concurrencyLimit ?? null)),
      requestP95: maximum(rows.map((row) => row.requestP95)),
      objectStoreMs: maximum(rows.map((row) => row.objectStoreMs)),
      jobsSucceeded: maximum(rows.map((row) => row.jobsSucceeded)),
      jobsFailed: maximum(rows.map((row) => row.jobsFailed)),
      jobP95: maximum(rows.map((row) => row.jobP95)),
    }))
}

function toPublic(input: HistoryPoint[]): AdminStatusHistoryPoint[] {
  return input.map((point) => ({
    ...point,
    at: new Date(point.at).toISOString(),
  }))
}

function parseStored(raw: string): HistoryPoint | null {
  try {
    const value = JSON.parse(raw) as Partial<HistoryPoint>
    if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return null
    return {
      at: value.at,
      cpuPercent: numeric(value.cpuPercent ?? null) ? value.cpuPercent! : null,
      workerCpuPercent: numeric(value.workerCpuPercent ?? null)
        ? value.workerCpuPercent!
        : null,
      diskUsedPercent: numeric(value.diskUsedPercent ?? null)
        ? value.diskUsedPercent!
        : null,
      apiRssMb: numeric(value.apiRssMb ?? null) ? value.apiRssMb! : null,
      workerRssMb: numeric(value.workerRssMb ?? null) ? value.workerRssMb! : null,
      queueWaiting: numeric(value.queueWaiting ?? null) ? value.queueWaiting! : null,
      queueDelayed: numeric(value.queueDelayed ?? null) ? value.queueDelayed! : null,
      oldestWaitMs: numeric(value.oldestWaitMs ?? null) ? value.oldestWaitMs! : null,
      concurrencyActive: numeric(value.concurrencyActive ?? null)
        ? value.concurrencyActive!
        : null,
      concurrencyLimit: numeric(value.concurrencyLimit ?? null)
        ? value.concurrencyLimit!
        : null,
      requestP95: numeric(value.requestP95 ?? null) ? value.requestP95! : null,
      objectStoreMs: numeric(value.objectStoreMs ?? null)
        ? value.objectStoreMs!
        : null,
      jobsSucceeded: numeric(value.jobsSucceeded ?? null)
        ? value.jobsSucceeded!
        : null,
      jobsFailed: numeric(value.jobsFailed ?? null) ? value.jobsFailed! : null,
      jobP95: numeric(value.jobP95 ?? null) ? value.jobP95! : null,
    }
  } catch {
    return null
  }
}

async function trimStoredHistory(redis: Redis, now: number): Promise<void> {
  const cutoff = now - HISTORY_RETENTION_MS
  await redis.zremrangebyscore(SYSTEM_HISTORY_KEY, 0, cutoff - 1)
  const count = await redis.zcard(SYSTEM_HISTORY_KEY)
  if (count > HISTORY_MAX_POINTS) {
    await redis.zremrangebyrank(
      SYSTEM_HISTORY_KEY,
      0,
      count - HISTORY_MAX_POINTS - 1,
    )
  }
}

async function readStoredHistory(
  redis: Redis,
  now: number,
): Promise<HistoryPoint[] | null> {
  if (typeof redis.zrangebyscore !== 'function') return null
  try {
    await trimStoredHistory(redis, now)
    const rows = await redis.zrangebyscore(
      SYSTEM_HISTORY_KEY,
      now - HISTORY_RETENTION_MS,
      now,
    )
    return rows.flatMap((raw) => {
      const point = parseStored(raw)
      return point ? [point] : []
    })
  } catch {
    return null
  }
}

export async function loadStatusSeries(
  redis: Redis,
  now: number,
): Promise<{
  historyLive: AdminStatusHistoryPoint[]
  history: AdminStatusHistoryPoint[]
  historyDay: AdminStatusHistoryPoint[]
}> {
  const stored = await readStoredHistory(redis, now)
  const source =
    stored != null && stored.length > 0
      ? trimHistoryPoints(stored, now)
      : trimHistoryPoints(points, now)
  const recent = source.filter((point) => point.at >= now - RECENT_MS)
  const live = trimHistoryPoints(livePoints, now, LIVE_MS, LIVE_MAX_POINTS)
  return {
    historyLive: toPublic(live),
    history: toPublic(recent),
    historyDay: toPublic(bucketStatusHistory(source)),
  }
}

export function resetStatusHistory(): void {
  points = []
  livePoints = []
  lastStoredAt = 0
  latestCpu = null
  latestDisk = null
  if (liveTimer) clearInterval(liveTimer)
  if (firstTimer) clearTimeout(firstTimer)
  liveTimer = null
  firstTimer = null
}

export function startStatusHistory(deps: StatusHistoryDeps): () => void {
  if (liveTimer || firstTimer) return () => resetStatusHistory()
  readHostCpuPercent()
  void trimStoredHistory(deps.redis, Date.now()).catch(() => undefined)
  const tick = () => {
    void recordStatusPoint(deps)
  }
  firstTimer = setTimeout(tick, FIRST_SAMPLE_MS)
  liveTimer = setInterval(tick, LIVE_SAMPLE_MS)
  firstTimer.unref?.()
  liveTimer.unref?.()
  return () => {
    resetStatusHistory()
  }
}

const OBJECT_STORE_TIMEOUT_MS = 3_000
let sampling = false

async function probeLatency(run: () => Promise<void>): Promise<number | null> {
  const started = Date.now()
  try {
    await run()
    return Date.now() - started
  } catch {
    return null
  }
}

function withTimeout(run: () => Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('检查超时')), ms)
    run().then(
      () => {
        clearTimeout(timer)
        resolve()
      },
      (err: unknown) => {
        clearTimeout(timer)
        reject(err instanceof Error ? err : new Error('检查失败'))
      },
    )
  })
}

export async function recordStatusPoint(deps: StatusHistoryDeps): Promise<void> {
  if (sampling) return
  sampling = true
  try {
    await writeStatusPoint(deps)
  } finally {
    sampling = false
  }
}

async function writeStatusPoint(deps: StatusHistoryDeps): Promise<void> {
  const now = Date.now()
  let cpuPercent: number | null = null
  try {
    cpuPercent = readHostCpuPercent()
  } catch {
    cpuPercent = null
  }
  let disk: Awaited<ReturnType<typeof readDisk>> | null = null
  try {
    disk = await readDisk()
  } catch {
    disk = null
  }
  latestCpu = cpuPercent
  if (disk) latestDisk = disk

  let queueWaiting: number | null = null
  let queueDelayed: number | null = null
  let oldestWaitMs: number | null = null
  let concurrencyActive: number | null = null
  try {
    const counts = await deps.jobQueue.getJobCounts('waiting', 'delayed', 'active')
    queueWaiting = counts.waiting ?? 0
    queueDelayed = counts.delayed ?? 0
    concurrencyActive = counts.active ?? 0
    if (queueWaiting > 0) {
      oldestWaitMs = await oldestWaitingMs(deps.jobQueue, now)
    }
  } catch {
    queueWaiting = null
    queueDelayed = null
    oldestWaitMs = null
    concurrencyActive = null
  }

  let workerCpuPercent: number | null = null
  let workerRssMb: number | null = null
  let concurrencyLimit: number | null = null
  try {
    const raw = await deps.redis.get(WORKER_HEARTBEAT_KEY)
    const beat = raw ? parseWorkerHeartbeat(raw) : null
    workerCpuPercent = beat?.host?.cpuPercent ?? null
    workerRssMb = beat?.sample?.rssMb ?? null
    concurrencyLimit = beat?.concurrencyLimit ?? null
  } catch {
    workerCpuPercent = null
    workerRssMb = null
    concurrencyLimit = null
  }
  const apiRssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10

  let requestP95: number | null = null
  try {
    requestP95 = summarizeRequests(now).p95
  } catch {
    requestP95 = null
  }

  let jobsSucceeded: number | null = null
  let jobsFailed: number | null = null
  let jobP95: number | null = null
  try {
    const jobs = summarizeJobWindow(await loadRecentFinishedJobs(deps.redis, now))
    jobsSucceeded = jobs.succeeded
    jobsFailed = jobs.failed
    jobP95 = jobs.p95
  } catch {
    jobsSucceeded = null
    jobsFailed = null
    jobP95 = null
  }

  const objectStoreMs = await probeLatency(() =>
    withTimeout(() => deps.objects.probe(), OBJECT_STORE_TIMEOUT_MS),
  )

  const point: HistoryPoint = {
    at: now,
    cpuPercent,
    workerCpuPercent,
    diskUsedPercent: disk?.usedPercent ?? null,
    apiRssMb,
    workerRssMb,
    queueWaiting,
    queueDelayed,
    oldestWaitMs,
    concurrencyActive,
    concurrencyLimit,
    requestP95,
    objectStoreMs,
    jobsSucceeded,
    jobsFailed,
    jobP95,
  }
  livePoints = trimHistoryPoints(
    [...livePoints, point],
    now,
    LIVE_MS,
    LIVE_MAX_POINTS,
  )
  if (now - lastStoredAt < HISTORY_INTERVAL_MS) return
  lastStoredAt = now
  points = trimHistoryPoints([...points, point], now)
  try {
    await deps.redis.zadd(SYSTEM_HISTORY_KEY, point.at, JSON.stringify(point))
    await trimStoredHistory(deps.redis, now)
  } catch {
    // The memory series still covers this process. Redis is retried next sample.
  }
}
