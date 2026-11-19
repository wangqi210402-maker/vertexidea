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

export type AdminOverview = {
  userCount: number
  activeJobCount: number
  pendingTemplateCount: number
  ledgerEntryCount: number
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
  diskUsedPercent: number | null
  queueWaiting: number | null
  oldestWaitMs: number | null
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

/** Admin-only snapshot. No secrets, proxy URLs, or connection strings. */
export type AdminSystemStatus = {
  checkedAt: string
  components: AdminSystemComponent[]
  performance: AdminSystemPerformance
}

export type { Job, PointsLedgerEntry }
