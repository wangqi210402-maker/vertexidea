import type {
  AdminConnectionGroup,
  AdminDiskSample,
  AdminHostSample,
  AdminJobWindow,
  AdminLiveTask,
  AdminProcessSample,
  AdminRequestWindow,
  AdminSystemComponent,
  AdminSystemStatus,
  AdminTaskBreakdown,
  AdminWorkload,
} from '@vertexidea/shared'
import { jobs, users } from '@vertexidea/db'
import type { Queue } from 'bullmq'
import { count, desc, eq, inArray, sql as drizzleSql } from 'drizzle-orm'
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

const OPEN_JOB_STATUSES = ['queued', 'running', 'partial'] as const
const LIVE_TASK_LIMIT = 80

export type OpenTaskLoad = {
  tasks: AdminLiveTask[]
  taskTotal: number
  queuedJobs: number
  runningJobs: number
  partialJobs: number
  runningUnits: number
  breakdown: AdminTaskBreakdown[]
}

export type SystemStatusDeps = {
  sql: ReturnType<typeof postgres>
  redis: Redis
  objects: ObjectStorePort
  jobQueue: Queue<JobQueuePayload>
  db?: Db
  loadRecentJobs?: (now: number) => Promise<FinishedJobTiming[]>
  loadOpenTasks?: (now: number) => Promise<OpenTaskLoad>
  sseConnections?: () => {
    total: number
    userChannels: number
    jobChannels: number
  }
  httpConnections?: () => Promise<number | null>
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
  const [pg, redisPing, store, beat, counts, pgConn, redisConn, httpConn, openTasks] =
    await Promise.all([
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
        deps.jobQueue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
      ),
      postgresConnections(deps.sql),
      redisConnections(deps.redis),
      readHttpConnections(deps),
      readOpenTasks(deps, now),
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
    workload: buildWorkload({
      workerState: worker.state,
      limit: beat.ok ? (beat.value?.concurrencyLimit ?? null) : null,
      counts: counts.ok ? counts.value : null,
      postgres: pgConn,
      redis: redisConn,
      http: httpConn,
      sse: readSseConnections(deps),
      openTasks,
    }),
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

function countOrNull(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function buildWorkload(input: {
  workerState: AdminSystemComponent['state']
  limit: number | null
  counts: { waiting?: number; active?: number; delayed?: number } | null
  postgres: AdminConnectionGroup
  redis: AdminConnectionGroup
  http: number | null
  sse: { total: number; userChannels: number; jobChannels: number } | null
  openTasks: OpenTaskLoad | null
}): AdminWorkload {
  const httpGroup: AdminConnectionGroup = {
    id: 'http',
    label: '入站连接',
    total: input.http,
    detail:
      input.http == null
        ? '读不到当前连到 API 的连接'
        : '当前连到 API 的连接，含页面长连接',
    rows: input.http == null ? [] : [{ label: '当前连接', count: input.http }],
  }
  const sseGroup: AdminConnectionGroup = input.sse
    ? {
        id: 'sse',
        label: '页面长连接',
        total: input.sse.total,
        detail: `账号频道 ${input.sse.userChannels} · 任务频道 ${input.sse.jobChannels}`,
        rows: [
          { label: '账号频道', count: input.sse.userChannels },
          { label: '任务频道', count: input.sse.jobChannels },
        ],
      }
    : {
        id: 'sse',
        label: '页面长连接',
        total: null,
        detail: '未采集',
        rows: [],
      }
  const known = [input.postgres.total, input.redis.total, input.http].filter(
    (value): value is number => value != null,
  )
  const tasks = input.openTasks
  return {
    concurrencyLimit: input.limit,
    concurrencyLimitStale: input.limit != null && input.workerState !== 'ok',
    concurrencyActive: input.counts ? (input.counts.active ?? 0) : null,
    concurrencyWaiting: input.counts ? (input.counts.waiting ?? 0) : null,
    concurrencyDelayed: input.counts ? countOrNull(input.counts.delayed) ?? 0 : null,
    queuedJobs: tasks?.queuedJobs ?? null,
    runningJobs: tasks?.runningJobs ?? null,
    partialJobs: tasks?.partialJobs ?? null,
    runningUnits: tasks?.runningUnits ?? null,
    connectionTotal: known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null,
    connections: [input.postgres, input.redis, httpGroup, sseGroup],
    tasks: tasks?.tasks ?? [],
    taskTotal: tasks?.taskTotal ?? null,
    breakdown: tasks?.breakdown ?? [],
  }
}

function readSseConnections(
  deps: SystemStatusDeps,
): { total: number; userChannels: number; jobChannels: number } | null {
  if (!deps.sseConnections) return null
  try {
    const value = deps.sseConnections()
    if (!value || !Number.isFinite(value.total)) return null
    return value
  } catch {
    return null
  }
}

async function readHttpConnections(deps: SystemStatusDeps): Promise<number | null> {
  if (!deps.httpConnections) return null
  try {
    const value = await deps.httpConnections()
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

type PgActivityApp = {
  application?: unknown
  state?: unknown
  n?: unknown
  max_connections?: unknown
}

async function postgresConnections(
  sql: SystemStatusDeps['sql'],
): Promise<AdminConnectionGroup> {
  try {
    const apps = await sql<PgActivityApp[]>`
      select coalesce(nullif(application_name, ''), '未命名') as application,
             coalesce(state, '未知') as state,
             count(*)::int as n,
             (select setting::int from pg_settings where name = 'max_connections') as max_connections
      from pg_stat_activity
      where datname = current_database()
      group by 1, 2
      order by 3 desc
      limit 12
    `
    return postgresConnectionGroup(Array.isArray(apps) ? apps : [])
  } catch (err) {
    return missingGroup(
      'postgres',
      'PostgreSQL',
      publicDetail(err instanceof Error ? err.message : '读不到数据库连接'),
    )
  }
}

function postgresConnectionGroup(apps: PgActivityApp[]): AdminConnectionGroup {
  let total = 0
  let active = 0
  let idle = 0
  let idleInTx = 0
  let max: number | null = null
  const rows: AdminConnectionGroup['rows'] = []
  for (const row of apps) {
    const n = asCount(row.n)
    if (n == null) continue
    total += n
    const state = textOr(row.state, '未知')
    if (state === 'active') active += n
    else if (state === 'idle') idle += n
    else if (state === 'idle in transaction') idleInTx += n
    if (max == null) max = asCount(row.max_connections)
    rows.push({
      label: `${textOr(row.application, '未命名')} · ${pgStateLabel(state)}`,
      count: n,
    })
  }
  if (total === 0) return missingGroup('postgres', 'PostgreSQL', '读不到数据库连接')
  if (max != null) rows.push({ label: '连接上限', count: max })
  const cap = max == null ? '' : ` · 上限 ${max}`
  return {
    id: 'postgres',
    label: 'PostgreSQL',
    total,
    detail: `活跃 ${active} · 空闲 ${idle} · 事务中空闲 ${idleInTx}${cap}`,
    rows,
  }
}

function pgStateLabel(state: string): string {
  if (state === 'active') return '活跃查询'
  if (state === 'idle') return '空闲'
  if (state === 'idle in transaction') return '事务中空闲'
  return state
}

async function redisConnections(redis: Redis): Promise<AdminConnectionGroup> {
  const info = (redis as { info?: (section?: string) => Promise<string> }).info
  if (typeof info !== 'function') {
    return missingGroup('redis', 'Redis', '读不到客户端数')
  }
  try {
    const raw = await info.call(redis, 'clients')
    return redisConnectionGroup(typeof raw === 'string' ? raw : '')
  } catch (err) {
    return missingGroup(
      'redis',
      'Redis',
      publicDetail(err instanceof Error ? err.message : '读不到客户端数'),
    )
  }
}

function redisConnectionGroup(raw: string): AdminConnectionGroup {
  const fields = parseInfo(raw)
  const total = asCount(fields.connected_clients)
  if (total == null) return missingGroup('redis', 'Redis', '读不到客户端数')
  const blocked = asCount(fields.blocked_clients)
  const pubsub = asCount(fields.pubsub_clients)
  const max = asCount(fields.maxclients)
  const rows = [
    { label: '已连接', count: total },
    ...(blocked == null ? [] : [{ label: '阻塞', count: blocked }]),
    ...(pubsub == null ? [] : [{ label: '订阅', count: pubsub }]),
    ...(max == null ? [] : [{ label: '客户端上限', count: max }]),
  ]
  const parts = [`已连接 ${total}`]
  if (blocked != null) parts.push(`阻塞 ${blocked}`)
  if (pubsub != null) parts.push(`订阅 ${pubsub}`)
  if (max != null) parts.push(`上限 ${max}`)
  return {
    id: 'redis',
    label: 'Redis',
    total,
    detail: parts.join(' · '),
    rows,
  }
}

function parseInfo(raw: string): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf(':')
    if (index <= 0) continue
    fields[trimmed.slice(0, index)] = trimmed.slice(index + 1)
  }
  return fields
}

function missingGroup(
  id: AdminConnectionGroup['id'],
  label: string,
  detail: string,
): AdminConnectionGroup {
  return { id, label, total: null, detail, rows: [] }
}

function asCount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

async function readOpenTasks(
  deps: SystemStatusDeps,
  now: number,
): Promise<OpenTaskLoad | null> {
  try {
    if (deps.loadOpenTasks) return await deps.loadOpenTasks(now)
    if (!deps.db) return null
    return await queryOpenTasks(deps.db, now)
  } catch {
    return null
  }
}

async function queryOpenTasks(db: Db, now: number): Promise<OpenTaskLoad> {
  const grouped = await db
    .select({
      module: jobs.module,
      feature: jobs.feature,
      status: jobs.status,
      role: jobs.role,
      c: count(),
    })
    .from(jobs)
    .where(inArray(jobs.status, [...OPEN_JOB_STATUSES]))
    .groupBy(jobs.module, jobs.feature, jobs.status, jobs.role)

  let taskTotal = 0
  let queuedJobs = 0
  let runningJobs = 0
  let partialJobs = 0
  let runningUnits = 0
  const breakdownMap = new Map<string, AdminTaskBreakdown>()
  for (const row of grouped) {
    const n = Number(row.c)
    if (!Number.isFinite(n)) continue
    taskTotal += n
    if (row.status === 'queued') queuedJobs += n
    if (row.status === 'running') {
      runningJobs += n
      if (row.role === 'unit') runningUnits += n
    }
    if (row.status === 'partial') partialJobs += n
    const key = `${row.module}\0${row.feature}\0${row.status}`
    const current = breakdownMap.get(key)
    if (current) current.count += n
    else {
      breakdownMap.set(key, {
        module: row.module,
        feature: row.feature,
        status: row.status,
        count: n,
      })
    }
  }

  const rows = await db
    .select({
      id: jobs.id,
      module: jobs.module,
      feature: jobs.feature,
      role: jobs.role,
      status: jobs.status,
      progress: jobs.progress,
      costPoints: jobs.costPoints,
      providerKey: jobs.providerKey,
      errorMessage: jobs.errorMessage,
      parentId: jobs.parentId,
      unitIndex: jobs.unitIndex,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
      userDisplayName: users.displayName,
      userPhoneMasked: users.phoneMasked,
      userEmail: users.email,
    })
    .from(jobs)
    .innerJoin(users, eq(users.id, jobs.userId))
    .where(inArray(jobs.status, [...OPEN_JOB_STATUSES]))
    .orderBy(
      drizzleSql`case ${jobs.status} when 'running' then 0 when 'partial' then 1 else 2 end`,
      desc(jobs.updatedAt),
    )
    .limit(LIVE_TASK_LIMIT)

  return {
    taskTotal,
    queuedJobs,
    runningJobs,
    partialJobs,
    runningUnits,
    breakdown: [...breakdownMap.values()].sort((a, b) => b.count - a.count),
    tasks: rows.map((row) => {
      const created = row.createdAt.getTime()
      return {
        id: row.id,
        userDisplayName: row.userDisplayName,
        userPhoneMasked: row.userPhoneMasked,
        userEmail: row.userEmail,
        module: row.module,
        feature: row.feature,
        role: row.role,
        status: row.status,
        progress: row.progress,
        costPoints: row.costPoints,
        providerKey: row.providerKey,
        errorMessage: clipText(row.errorMessage),
        parentId: row.parentId,
        unitIndex: row.unitIndex,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        ageMs: Number.isFinite(created) ? Math.max(0, now - created) : 0,
      }
    }),
  }
}

function clipText(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed
}
