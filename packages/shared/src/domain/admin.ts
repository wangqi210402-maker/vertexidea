import type { Job } from '../api/job.js'
import type { JobTimelineEvent } from '../api/job-timeline.js'
import type { AdminLedgerFlow } from './points-ledger-labels.js'
import type { Me, PointsLedgerEntry } from './me.js'
import type { Template } from './templates.js'

export type AdminUserRow = Me & {
  /** Mock-only account status for oversight UI. */
  status: 'active' | 'suspended'
  /** Mainland mobile, 11 digits. Admin oversight only; `Me` stays masked. */
  phone: string | null
  inviteCode: string
  /** Display name of the direct inviter. */
  invitedByDisplayName: string | null
  directInviteeCount: number
  /** Null follows the global invite rate. */
  referralRatePercent: number | null
  effectiveReferralRatePercent: number
  /** Withdrawable invite points, separate from generation points. */
  invitePointsBalance: number
}

/** Site-wide admin job queue row — product Job plus owner display fields. */
export type AdminJobRow = Job & {
  userId: string
  userDisplayName: string
  userPhoneMasked?: string | null
  userEmail?: string | null
}

/** Admin job detail: full job + diagnostic fields + execution timeline. */
export type AdminJobDetail = AdminJobRow & {
  orgId: string
  projectId: string
  providerKey?: string | null
  providerRef?: string | null
  timeline: JobTimelineEvent[]
}

export type AdminUserStatusRequest = {
  status: 'active' | 'suspended'
}

export type AdminUserStatusResult = AdminUserRow

export type AdminResetPasswordRequest = {
  newPassword: string
}

export type AdminResetPasswordResult = { ok: true }

/** Operator assigns a login phone after verifying identity out of band. */
export type AdminAssignPhoneRequest = {
  phone: string
}

export type AdminAssignPhoneResult = AdminUserRow

export type AdminAdjustPointsRequest = {
  /** Integer delta; positive credits, negative debits. */
  delta: number
  reason: string
}

export type AdminAdjustPointsResult = AdminUserRow

export type AdminTemplateRow = Template & {
  moderation: 'pending' | 'approved' | 'rejected'
}

export type ModerateTemplateRequest = {
  action: 'approve' | 'reject'
  note?: string
}

export type ModerateTemplateResult = AdminTemplateRow

/** Site-wide points ledger row for admin oversight. */
export type AdminLedgerEntry = {
  id: string
  createdAt: string
  flow: AdminLedgerFlow
  /** 项目名称 */
  projectName: string
  /** 类目. Empty when this flow has none. */
  itemName: string
  delta: number
  balanceAfter: number
  /** 备注. Operator reason; null for recharge and feature debits. */
  note: string | null
  userId: string
  userDisplayName: string
  userPhoneMasked?: string | null
  userEmail?: string | null
}

/**
 * Operator morning view. Counts are for the Shanghai calendar day in `day`,
 * except `usersTotal` and `jobsOpen`, which are current totals.
 * Template moderation is not a stored state, so this payload does not pretend
 * there is a pending-review queue. Ledger row counts are not included.
 */
export type AdminOverview = {
  /** `YYYY-MM-DD` in Asia/Shanghai. */
  day: string
  usersTotal: number
  usersToday: number
  /** Finished unit jobs. Batch parents are not counted again. */
  jobsSucceededToday: number
  jobsFailedToday: number
  jobsCancelledToday: number
  /** Queued, running, or partial, including batch parents. */
  jobsOpen: number
  /** Points from recharge since Shanghai midnight. */
  rechargePointsToday: number
  /** Points spent on work. Operator deductions are not included. */
  spentPointsToday: number
}

export type AdminSystemComponentId =
  | 'postgres'
  | 'redis'
  | 'objectStore'
  | 'worker'
  | 'queue'

export type AdminSystemComponentState = 'ok' | 'degraded' | 'down'

export type AdminSystemComponent = {
  id: AdminSystemComponentId
  label: string
  state: AdminSystemComponentState
  latencyMs: number | null
  detail: string
}

export type AdminProcessSampleId = 'api' | 'worker'

export type AdminProcessSample = {
  id: AdminProcessSampleId
  label: string
  /** `down` when the worker heartbeat is missing or expired. API is `ok` when this payload exists. */
  state: 'ok' | 'down'
  uptimeSec: number | null
  rssMb: number | null
  heapUsedMb: number | null
  eventLoopDelayMs: number | null
}

/** In-process API traffic. `errorRate` is 5xx / count, from 0 to 1. */
export type AdminRequestWindow = {
  windowSec: number
  count: number
  errorCount: number
  errorRate: number
  p50: number | null
  p95: number | null
}

export type AdminDiskSample = {
  usedPercent: number | null
  freeMb: number | null
  totalMb: number | null
}

export type AdminHostSample = {
  id: 'api' | 'worker'
  label: string
  state: 'ok' | 'down'
  /** Whole-machine CPU since the previous sample, 0–100. */
  cpuPercent: number | null
  disk: AdminDiskSample | null
}

/** Finished generation jobs. Duration is enqueue to terminal status. */
export type AdminJobWindow = {
  windowSec: number
  succeeded: number
  failed: number
  p50: number | null
  p95: number | null
}

export type AdminStatusHistoryPoint = {
  at: string
  cpuPercent: number | null
  /** Worker host CPU from its heartbeat. Null before that field was sampled. */
  workerCpuPercent: number | null
  diskUsedPercent: number | null
  apiRssMb: number | null
  workerRssMb: number | null
  queueWaiting: number | null
  queueDelayed: number | null
  oldestWaitMs: number | null
  /** Jobs the worker is executing. */
  concurrencyActive: number | null
  /** Worker slot cap. Null when the heartbeat did not report it. */
  concurrencyLimit: number | null
  requestP95: number | null
  objectStoreMs: number | null
  jobsSucceeded: number | null
  jobsFailed: number | null
  jobP95: number | null
}

export type AdminSystemPerformance = {
  processes: AdminProcessSample[]
  requests: AdminRequestWindow
  hosts: AdminHostSample[]
  /** Age of the oldest waiting queue job. Null when nothing is waiting. */
  queueWaitMs: number | null
  jobs: AdminJobWindow
  /** Samples from the last 2 minutes, about 2s apart. Kept in memory only. */
  historyLive: AdminStatusHistoryPoint[]
  /** Samples from the last 5 minutes, about 15s apart. */
  history: AdminStatusHistoryPoint[]
  /** One point per 5 minutes, covering at most the last 24 hours. */
  historyDay: AdminStatusHistoryPoint[]
}

export type AdminConnectionRow = {
  label: string
  count: number
}

/** One connection family. `total` is null when that family could not be read. */
export type AdminConnectionGroup = {
  id: 'postgres' | 'redis' | 'http' | 'sse'
  label: string
  total: number | null
  detail: string
  rows: AdminConnectionRow[]
}

/** An open generation job. No input payload and no signed media. */
export type AdminLiveTask = {
  id: string
  userDisplayName: string
  userPhoneMasked: string | null
  userEmail: string | null
  module: string
  feature: string
  role: string
  status: string
  progress: number
  costPoints: number
  providerKey: string | null
  errorMessage: string | null
  parentId: string | null
  unitIndex: number | null
  createdAt: string
  updatedAt: string
  ageMs: number
}

export type AdminTaskBreakdown = {
  module: string
  feature: string
  status: string
  count: number
}

/**
 * Live capacity, connections, and open jobs.
 * `connectionTotal` adds database, Redis, and inbound sockets.
 * Page streams are already inside the inbound count, so they are not added again.
 */
export type AdminWorkload = {
  concurrencyLimit: number | null
  concurrencyLimitStale: boolean
  concurrencyActive: number | null
  concurrencyWaiting: number | null
  concurrencyDelayed: number | null
  queuedJobs: number | null
  runningJobs: number | null
  partialJobs: number | null
  /** `role=unit` rows whose status is running. */
  runningUnits: number | null
  connectionTotal: number | null
  connections: AdminConnectionGroup[]
  tasks: AdminLiveTask[]
  /** Open jobs in the database. Null when the count could not be read. */
  taskTotal: number | null
  breakdown: AdminTaskBreakdown[]
}

/** Admin-only snapshot. No secrets, proxy URLs, or connection strings. */
export type AdminSystemStatus = {
  checkedAt: string
  components: AdminSystemComponent[]
  performance: AdminSystemPerformance
  workload: AdminWorkload
}

export type { Job, PointsLedgerEntry }
