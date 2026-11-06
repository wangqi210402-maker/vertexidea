import type { Job, JobStatus } from '../../api/job.js'
import { isTerminalJobStatus } from '../../api/job.js'

/**
 * Aggregate progress across jobs for dashboards / workbench.
 * Terminal jobs count as 100 (succeeded/cancelled/archived) or keep progress (failed).
 */
export function aggregateJobProgress(jobs: readonly Job[]): {
  count: number
  averageProgress: number
  byStatus: Record<JobStatus, number>
  activeCount: number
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
    return { count: 0, averageProgress: 0, byStatus, activeCount: 0 }
  }

  let sum = 0
  let activeCount = 0

  for (const job of jobs) {
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1
    if (!isTerminalJobStatus(job.status)) activeCount += 1

    if (job.status === 'succeeded' || job.status === 'archived') {
      sum += 100
    } else if (job.status === 'cancelled') {
      sum += job.progress
    } else {
      sum += clampProgress(job.progress)
    }
  }

  return {
    count: jobs.length,
    averageProgress: Math.round((sum / jobs.length) * 100) / 100,
    byStatus,
    activeCount,
  }
}

function clampProgress(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, n))
}
