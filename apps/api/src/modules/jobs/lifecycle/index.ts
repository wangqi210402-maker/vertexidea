/**
 * Job Lifecycle — single authority for open-job runtime truth.
 *
 * Worker / JobService / Admin must go through these APIs instead of
 * interpreting Bull + Redis live + heartbeat independently.
 */

export {
  deriveTruth,
  isWorkerHeartbeatDown,
} from './truth.js'
export {
  WORKER_UNAVAILABLE_REASON,
  WORKER_DOWN_HEARTBEAT_MS,
  INFLIGHT_GRACE_MS,
  INFLIGHT_SCAN_MS,
  FAILED_BOOT_SCAN_LIMIT,
  type JobLive,
  type JobLiveStatus,
  type JobRuntimeInput,
  type JobRuntimeTruth,
  type LifecycleAction,
  type ProductJobStatus,
  type QueuePresence,
} from './types.js'

export {
  JOB_LIVE_TTL_SEC,
  jobLiveKey,
  clampJobProgress,
  isDurableJobStatus,
  mergeJobLive,
  setJobLive,
  touchJobBeat,
  rememberJobLive,
  readJobLives,
  clearJobLive,
  forgetJobLive,
  applyLiveProgress,
  overlayJobLive,
  type JobLiveRedis,
} from './live.js'

export {
  JOBS_INFLIGHT_KEY,
  queuePresence,
  reconcileAction,
  markInflight,
  clearInflight,
  listInflightIds,
  scanInflight,
  type ReconcileAction,
} from './inflight.js'

export {
  QUEUE_STALL_LIMIT_REASON,
  isTerminalBullFailure,
  failedStatusPatch,
  queueTerminalFailureMessage,
  settleQueueFailedJob,
  type QueueFailRow,
  type SettleQueueFailureResult,
} from './settle.js'

export { requeueMissingJob } from './requeue.js'

export {
  markQueued,
  markExecuting,
  reportProgress,
  onStalled,
  clearOpenRuntime,
} from './transitions.js'

export { reconcileTick, type ReconcileTickDeps } from './reconcile.js'

export {
  PHASE_TIMEOUT_MS,
  phaseTimeoutMs,
  executionSignal,
  type ExecutionPhase,
} from './timeouts.js'

export {
  recordTimeline,
  rememberTimeline,
  listTimeline,
  synthesizeTimeline,
  loadTimelineOrSynthetic,
  rememberPipelineMessage,
  fillTimelineStep,
  type TimelineRecordInput,
} from './timeline.js'
