/** Product-facing open status while Postgres may still say `queued`. */
export type ProductJobStatus = 'queued' | 'running'

export type JobLiveStatus = 'queued' | 'running'

export type JobLive = {
  status: JobLiveStatus
  progress: number
  /** Last worker heartbeat on this open job, unix ms. Absent until the worker touches it. */
  beatAt?: number
}

export type QueuePresence =
  | 'active'
  | 'waiting'
  | 'delayed'
  | 'paused'
  | 'failed'
  | 'completed'
  | 'missing'
  | 'other'

/**
 * What reconcile / transitions must do next.
 * `keep` = no Redis/PG mutation from the reconciler.
 */
export type LifecycleAction =
  | 'keep'
  | 'demote_live'
  | 'settle_failed'
  | 'requeue'
  | 'release'

export type JobRuntimeInput = {
  /** Durable Postgres status. */
  pgStatus: string
  /** BullMQ presence for this job id (or fan-out aggregate). */
  bullPresence: QueuePresence
  /**
   * Age hint for missing / waiting jobs.
   * Missing: ms since Redis `beatAt`, or `createdAt` when the worker has not touched Redis.
   * Waiting: ms since Bull enqueue timestamp.
   * `null` = unknown / not applicable.
   */
  ageMs: number | null
  /** ms since last worker heartbeat; `null` = no heartbeat key. */
  workerHeartbeatAgeMs: number | null
  /** Redis live overlay, if any. */
  live: JobLive | null
}

export type JobRuntimeTruth = {
  /** Status the product should show for an open row. */
  displayStatus: ProductJobStatus
  action: LifecycleAction
  /** Settle / fail reason when action is `settle_failed`. */
  reason?: string
}

export const WORKER_UNAVAILABLE_REASON = '任务 Worker 不可用，请重新提交'

/** Heartbeat older than this ⇒ worker treated as down (aligned with admin). */
export const WORKER_DOWN_HEARTBEAT_MS = 30_000

/** Missing / waiting jobs younger than this are still in a normal window. */
export const INFLIGHT_GRACE_MS = 60_000

export const INFLIGHT_SCAN_MS = 30_000

/** How many already-failed BullMQ jobs to settle once at worker boot. */
export const FAILED_BOOT_SCAN_LIMIT = 200
