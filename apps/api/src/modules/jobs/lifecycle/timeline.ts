import { and, asc, desc, eq, max } from 'drizzle-orm'
import { jobTimelineEvents, jobs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  timelineStepFromPipelineMessage,
  type JobTimelineEvent,
  type JobTimelinePhase as JobTimelinePhaseName,
  type JobTimelineStep as JobTimelineStepName,
} from '@vertexidea/shared'
import type { Db } from '../../../infra/pg.js'
import { newId } from '../../../infra/ids.js'

export type TimelineRecordInput = {
  jobId: string
  step: JobTimelineStepName
  phase: JobTimelinePhaseName
  channelId?: string | null
  modelKey?: string | null
  message?: string | null
  detail?: Record<string, unknown> | null
  at?: Date
}

function toDto(row: typeof jobTimelineEvents.$inferSelect): JobTimelineEvent {
  return {
    id: row.id,
    jobId: row.jobId,
    seq: row.seq,
    at: row.at.toISOString(),
    step: row.step,
    phase: row.phase as JobTimelinePhaseName,
    channelId: row.channelId,
    modelKey: row.modelKey,
    message: row.message,
    detail: row.detail ?? null,
  }
}

/**
 * Append one timeline event. Never throws to callers — logging only.
 * Seq is max(seq)+1 per job (race-safe enough for admin observability).
 */
export async function recordTimeline(
  db: Db,
  input: TimelineRecordInput,
): Promise<JobTimelineEvent | null> {
  try {
    const [agg] = await db
      .select({ m: max(jobTimelineEvents.seq) })
      .from(jobTimelineEvents)
      .where(eq(jobTimelineEvents.jobId, input.jobId))
    const nextSeq = (agg?.m ?? 0) + 1
    const id = newId('jtl')
    const at = input.at ?? new Date()
    const [row] = await db
      .insert(jobTimelineEvents)
      .values({
        id,
        jobId: input.jobId,
        seq: nextSeq,
        at,
        step: String(input.step),
        phase: input.phase,
        channelId: input.channelId ?? null,
        modelKey: input.modelKey ?? null,
        message: input.message ?? null,
        detail: input.detail ?? null,
      })
      .returning()
    return row ? toDto(row) : null
  } catch (err) {
    console.error(`[lifecycle] timeline ${input.jobId}/${input.step}`, err)
    return null
  }
}

export async function rememberTimeline(
  db: Db,
  input: TimelineRecordInput,
): Promise<void> {
  await recordTimeline(db, input)
}

export async function listTimeline(
  db: Db,
  jobId: string,
): Promise<JobTimelineEvent[]> {
  const rows = await db
    .select()
    .from(jobTimelineEvents)
    .where(eq(jobTimelineEvents.jobId, jobId))
    .orderBy(asc(jobTimelineEvents.seq))
  return rows.map(toDto)
}

/**
 * Pre-feature jobs have no events. Build a minimal skeleton from the durable row.
 */
export function synthesizeTimeline(row: {
  id: string
  status: string
  createdAt: Date
  updatedAt: Date
  errorMessage?: string | null
}): JobTimelineEvent[] {
  const queued: JobTimelineEvent = {
    id: `syn_${row.id}_queued`,
    jobId: row.id,
    seq: 1,
    at: row.createdAt.toISOString(),
    step: JobTimelineStep.Queued,
    phase: JobTimelinePhase.Succeeded,
    message: '任务进入队列',
    synthetic: true,
  }
  if (row.status === 'queued' || row.status === 'running') {
    if (row.status === 'running') {
      return [
        queued,
        {
          id: `syn_${row.id}_running`,
          jobId: row.id,
          seq: 2,
          at: row.updatedAt.toISOString(),
          step: JobTimelineStep.WorkerClaimed,
          phase: JobTimelinePhase.Started,
          message: '任务执行中（无详细步骤日志）',
          synthetic: true,
        },
      ]
    }
    return [queued]
  }
  if (row.status === 'failed' || row.status === 'cancelled') {
    return [
      queued,
      {
        id: `syn_${row.id}_failed`,
        jobId: row.id,
        seq: 2,
        at: row.updatedAt.toISOString(),
        step: JobTimelineStep.Failed,
        phase: JobTimelinePhase.Failed,
        message: row.errorMessage ?? '任务失败',
        synthetic: true,
      },
    ]
  }
  return [
    queued,
    {
      id: `syn_${row.id}_finished`,
      jobId: row.id,
      seq: 2,
      at: row.updatedAt.toISOString(),
      step: JobTimelineStep.Finished,
      phase: JobTimelinePhase.Succeeded,
      message: '结束',
      synthetic: true,
    },
  ]
}

export async function loadTimelineOrSynthetic(
  db: Db,
  jobId: string,
): Promise<JobTimelineEvent[]> {
  const events = await listTimeline(db, jobId)
  if (events.length > 0) return events
  const [row] = await db
    .select({
      id: jobs.id,
      status: jobs.status,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
      errorMessage: jobs.errorMessage,
    })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1)
  if (!row) return []
  return synthesizeTimeline(row)
}

/** Map pipeline message → started timeline step. */
export async function rememberPipelineMessage(
  db: Db,
  jobId: string,
  message: string | undefined | null,
  extras?: {
    channelId?: string | null
    modelKey?: string | null
    progress?: number
  },
): Promise<void> {
  const step = timelineStepFromPipelineMessage(message)
  if (!step) return
  await rememberTimeline(db, {
    jobId,
    step,
    phase: JobTimelinePhase.Started,
    channelId: extras?.channelId,
    modelKey: extras?.modelKey,
    message: message ?? null,
    detail: null,
  })
}

/**
 * Write the step's real payload onto the existing row.
 * Prompt writing first records an empty start; the finished text replaces it.
 */
export async function fillTimelineStep(
  db: Db,
  input: {
    jobId: string
    step: string
    phase: JobTimelinePhaseName
    message?: string | null
    detail: Record<string, unknown>
  },
): Promise<void> {
  try {
    const [row] = await db
      .select({ id: jobTimelineEvents.id })
      .from(jobTimelineEvents)
      .where(
        and(
          eq(jobTimelineEvents.jobId, input.jobId),
          eq(jobTimelineEvents.step, input.step),
        ),
      )
      .orderBy(desc(jobTimelineEvents.seq))
      .limit(1)
    if (!row) {
      await rememberTimeline(db, {
        jobId: input.jobId,
        step: input.step,
        phase: input.phase,
        message: input.message,
        detail: input.detail,
      })
      return
    }
    await db
      .update(jobTimelineEvents)
      .set({
        phase: input.phase,
        message: input.message ?? null,
        detail: input.detail,
      })
      .where(eq(jobTimelineEvents.id, row.id))
  } catch (err) {
    console.error(`[lifecycle] timeline fill ${input.jobId}/${input.step}`, err)
  }
}
