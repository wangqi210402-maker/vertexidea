/** @deprecated Import from `./lifecycle/index.js` — re-export for transitional callers. */
export {
  JOBS_INFLIGHT_KEY,
  INFLIGHT_GRACE_MS,
  INFLIGHT_SCAN_MS,
  FAILED_BOOT_SCAN_LIMIT,
  queuePresence,
  reconcileAction,
  markInflight,
  clearInflight,
  listInflightIds,
  scanInflight,
  type QueuePresence,
  type ReconcileAction,
} from './lifecycle/inflight.js'
