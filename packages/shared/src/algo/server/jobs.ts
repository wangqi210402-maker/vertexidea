import type { Job, JobStatus } from '../../api/job.js'
import { isAbnormalJobStatus, isTerminalJobStatus } from '../../api/job.js'

/**
 * Aggregate progress across jobs for dashboards / workbench / task-center strips.
 * Counts are **job identities**, never invented output slots.
 * Terminal jobs count as 100 (succeeded/archived) or keep progress (failed/cancelled).
 */
export function aggregateJobProgress(jobs: readonly Job[]): {
  count: number
  averageProgress: number
  byStatus: Record<JobStatus, number>
  activeCount: number
  /** failed + cancelled — task-center "异常" bucket (not "执行中断" alone). */
  abnormalCount: number
} {
  const byStatus: Record<JobStatus, number> = {
    queued: 0,
    running: 0,
    partial: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    archived: 0,
  }

  if (jobs.length === 0) {
    return {
      count: 0,
      averageProgress: 0,
      byStatus,
      activeCount: 0,
      abnormalCount: 0,
    }
  }

  let sum = 0
  let activeCount = 0
  let abnormalCount = 0

  for (const job of jobs) {
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1
    if (!isTerminalJobStatus(job.status)) activeCount += 1
    if (isAbnormalJobStatus(job.status)) abnormalCount += 1

    if (job.status === 'succeeded' || job.status === 'archived') {
      sum += 100
    } else if (job.status === 'cancelled' || job.status === 'failed') {
      sum += clampProgress(job.progress)
    } else {
      sum += clampProgress(job.progress)
    }
  }

  return {
    count: jobs.length,
    averageProgress: Math.round((sum / jobs.length) * 100) / 100,
    byStatus,
    activeCount,
    abnormalCount,
  }
}

function clampProgress(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, n))
}
