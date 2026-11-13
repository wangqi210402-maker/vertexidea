import {
  INFLIGHT_GRACE_MS,
  WORKER_DOWN_HEARTBEAT_MS,
  WORKER_UNAVAILABLE_REASON,
  type JobRuntimeInput,
  type JobRuntimeTruth,
} from './types.js'

function isTerminalPg(status: string): boolean {
  return (
    status === 'succeeded' ||
    status === 'failed' ||
    status === 'cancelled' ||
    status === 'archived'
  )
}

function workerDown(heartbeatAgeMs: number | null): boolean {
  if (heartbeatAgeMs == null) return true
  return heartbeatAgeMs > WORKER_DOWN_HEARTBEAT_MS
}

function pastGrace(ageMs: number | null, graceMs: number): boolean {
  return ageMs != null && ageMs >= graceMs
}

/**
 * Single authority for open-job product status + reconciler action.
 * Rule: Bull must be `active` to display `running`.
 */
export function deriveTruth(
  input: JobRuntimeInput,
  graceMs: number = INFLIGHT_GRACE_MS,
): JobRuntimeTruth {
  if (isTerminalPg(input.pgStatus)) {
    return { displayStatus: 'queued', action: 'release' }
  }

  const { bullPresence, live, ageMs, workerHeartbeatAgeMs } = input
  const liveRunning = live?.status === 'running'

  if (bullPresence === 'failed' || bullPresence === 'completed') {
    return {
      displayStatus: 'queued',
      action: 'settle_failed',
      reason:
        bullPresence === 'failed'
          ? '队列任务已失败'
          : '任务执行中断（worker 已退出），请重新提交',
    }
  }

  if (bullPresence === 'missing') {
    if (ageMs == null) {
      return { displayStatus: 'queued', action: 'release' }
    }
    if (pastGrace(ageMs, graceMs)) {
      return { displayStatus: 'queued', action: 'requeue' }
    }
    return { displayStatus: 'queued', action: 'keep' }
  }

  if (bullPresence === 'active') {
    return { displayStatus: 'running', action: 'keep' }
  }

  if (
    bullPresence === 'waiting' ||
    bullPresence === 'delayed' ||
    bullPresence === 'paused'
  ) {
    const down = workerDown(workerHeartbeatAgeMs)
    // Orphan after crash: was marked running, now waiting, old enough.
    if (liveRunning && pastGrace(ageMs, graceMs)) {
      return {
        displayStatus: 'queued',
        action: 'settle_failed',
        reason: WORKER_UNAVAILABLE_REASON,
      }
    }
    if (down && pastGrace(ageMs, graceMs)) {
      return {
        displayStatus: 'queued',
        action: 'settle_failed',
        reason: WORKER_UNAVAILABLE_REASON,
      }
    }
    if (liveRunning) {
      return { displayStatus: 'queued', action: 'demote_live' }
    }
    return { displayStatus: 'queued', action: 'keep' }
  }

  // unknown bull state — never invent running
  if (liveRunning) {
    return { displayStatus: 'queued', action: 'demote_live' }
  }
  return { displayStatus: 'queued', action: 'keep' }
}

export function isWorkerHeartbeatDown(
  heartbeatAgeMs: number | null,
): boolean {
  return workerDown(heartbeatAgeMs)
}
