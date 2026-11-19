import { AsyncLocalStorage } from 'node:async_hooks'
import { eq, max } from 'drizzle-orm'
import { jobTimelineEvents, jobs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  isCancellableJobStatus,
  timelineStepMeansUpstreamSubmitted,
} from '@vertexidea/shared'
import type { Db } from './pg.js'
import { newId } from './ids.js'

/**
 * Thrown when a worker reaches upstream after the user already stopped the job.
 * The row is already terminal, so settle must not release the reserve again.
 */
export class JobCancelledError extends Error {
  constructor() {
    super('任务已终止')
    this.name = 'JobCancelledError'
  }
}

type UpstreamScope = { db: Db; jobId: string }

const storage = new AsyncLocalStorage<UpstreamScope>()

export function runWithJobUpstreamScope<T>(
  scope: UpstreamScope,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(scope, fn)
}

/**
 * Call immediately before an upstream HTTP request.
 * Locks the job, refuses a cancelled row, and records the submit before the lock is released.
 * No-op outside a worker (admin debug, unit tests).
 */
export async function claimUpstreamSubmit(): Promise<void> {
  const scope = storage.getStore()
  if (!scope) return
  await scope.db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: jobs.status })
      .from(jobs)
      .where(eq(jobs.id, scope.jobId))
      .limit(1)
      .for('update')
    if (!row || !isCancellableJobStatus(row.status)) {
      throw new JobCancelledError()
    }
    const steps = await tx
      .select({ step: jobTimelineEvents.step })
      .from(jobTimelineEvents)
      .where(eq(jobTimelineEvents.jobId, scope.jobId))
    if (steps.some((item) => timelineStepMeansUpstreamSubmitted(item.step))) {
      return
    }
    const [agg] = await tx
      .select({ m: max(jobTimelineEvents.seq) })
      .from(jobTimelineEvents)
      .where(eq(jobTimelineEvents.jobId, scope.jobId))
    await tx.insert(jobTimelineEvents).values({
      id: newId('jtl'),
      jobId: scope.jobId,
      seq: (agg?.m ?? 0) + 1,
      at: new Date(),
      step: JobTimelineStep.UpstreamSubmit,
      phase: JobTimelinePhase.Started,
      message: '提交上游',
    })
  })
}
