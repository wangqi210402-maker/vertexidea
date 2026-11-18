import { eq } from 'drizzle-orm'
import { Queue } from 'bullmq'
import { jobs } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'
import type { JobQueuePayload } from '../job-service.js'
import { fanoutDispatchBullId } from './fanout-presence.js'

/**
 * The queue record is gone but the job row is still open.
 * Put the same job id back so the next worker runs it, instead of failing it.
 */
export async function requeueMissingJob(deps: {
  db: Db
  queue: Queue<JobQueuePayload>
  jobId: string
}): Promise<'requeued' | 'terminal' | 'absent'> {
  const [row] = await deps.db
    .select()
    .from(jobs)
    .where(eq(jobs.id, deps.jobId))
    .limit(1)
  if (!row) return 'absent'
  if (
    row.status === 'succeeded' ||
    row.status === 'failed' ||
    row.status === 'cancelled' ||
    row.role === 'batch'
  ) {
    return 'terminal'
  }
  const payload: JobQueuePayload = {
    jobId: row.id,
    orgId: row.orgId,
    projectId: row.projectId,
    userId: row.userId,
    module: row.module,
    feature: row.feature,
    input: row.input,
    costPoints: row.costPoints,
    providerKey: row.providerKey,
    ...(row.module === 'effectgen' && row.feature === 'white-bg'
      ? { whiteBg: { phase: 'recognize' as const } }
      : {}),
    ...(row.module === 'effectgen' && row.feature === 'model-white'
      ? { modelWhite: { phase: 'recognize' as const } }
      : {}),
    ...(row.module === 'effectgen' && row.feature === 'buyer-show'
      ? { buyerShow: { phase: 'recognize' as const } }
      : {}),
    ...(row.module === 'effectgen' && row.feature === 'model-studio'
      ? { modelStudio: { phase: 'recognize' as const } }
      : {}),
  }
  try {
    await deps.queue.add('execute', payload, {
      jobId: fanoutDispatchBullId(row.id, row.feature) ?? row.id,
      removeOnComplete: 1000,
      removeOnFail: 5000,
      attempts: 1,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (!/exists|duplicate/i.test(message)) throw err
  }
  return 'requeued'
}
