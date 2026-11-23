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

const SECRET_KEY = /api[_-]?key|authorization|password|secret|token/i
const MAX_SEND_STRING = 16_000

export type UpstreamSend = {
  path: string
  body?: unknown
}

/** Request snapshot stored on the timeline. Secrets and inline binaries are not kept. */
export function timelineSendDetail(
  path: string,
  body: unknown,
): Record<string, unknown> {
  return { path, body: redactSendValue(body) }
}

function redactSendValue(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:') || (value.length > 2_000 && !/\s/.test(value))) {
      return `[省略 ${value.length} 字符]`
    }
    if (value.length > MAX_SEND_STRING) {
      return `${value.slice(0, MAX_SEND_STRING)}…（共 ${value.length} 字符）`
    }
    return value
  }
  if (Array.isArray(value)) return value.map(redactSendValue)
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      next[key] = SECRET_KEY.test(key) ? '[已隐藏]' : redactSendValue(item)
    }
    return next
  }
  return value ?? null
}

/**
 * Call immediately before an upstream HTTP request.
 * Locks the job, refuses a cancelled row, and records the submit before the lock is released.
 * A body is recorded on every send. A bare claim still records only the first submit.
 * No-op outside a worker (admin debug, unit tests).
 */
export async function claimUpstreamSubmit(send?: UpstreamSend): Promise<void> {
  const scope = storage.getStore()
  if (!scope) return
  const detail = send ? timelineSendDetail(send.path, send.body ?? null) : null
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
    if (!detail) {
      const steps = await tx
        .select({ step: jobTimelineEvents.step })
        .from(jobTimelineEvents)
        .where(eq(jobTimelineEvents.jobId, scope.jobId))
      if (steps.some((item) => timelineStepMeansUpstreamSubmitted(item.step))) {
        return
      }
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
      detail,
    })
  })
}
