import { and, count, eq, inArray, sql } from 'drizzle-orm'
import { jobOutputs, jobs } from '@vertexidea/db'
import {
  RealtimeEventType,
  WHITE_BG_GENERATE_PROGRESS,
  isWhiteBgAngleId,
  jobLedgerLabels,
  parseWhiteBgJobInput,
  whiteBgBillableAngleCount,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
  type WhiteBgAngleId,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import type { Db } from '../infra/pg.js'
import { ensureObjectThumb } from '../infra/image-thumb.js'
import type { ObjectStorePort } from '../infra/object-store.js'
import { HotResource, type ReadCache } from '../infra/read-cache.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ChannelService } from '../modules/channels/catalog/channel-service.js'
import {
  deleteWhiteBgPrepared,
  loadWhiteBgPrepared,
  saveWhiteBgPrepared,
  whiteBgAngleBullId,
} from '../modules/generation/white-bg-fanout.js'
import {
  recognizeWhiteBg,
  renderWhiteBgAngle,
} from '../modules/generation/pipelines/white-bg.js'
import type { GenerationPipelineContext } from '../modules/generation/types.js'
import { clearInflight } from '../modules/jobs/inflight.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import { settleQueueFailedJob } from './settle-queue-failure.js'

const ACTIVE = ['queued', 'running'] as const

export type WhiteBgJobQueue = {
  add: (
    name: string,
    data: JobQueuePayload,
    opts: {
      jobId: string
      removeOnComplete: number
      removeOnFail: number
      attempts: number
    },
  ) => Promise<unknown>
  remove: (jobId: string) => Promise<number>
}

type Deps = {
  db: Db
  wallet: WalletService
  sse: SseHub
  payload: JobQueuePayload
  redis: Redis
  objects?: ObjectStorePort
  channels?: ChannelService
  hot: ReadCache
  queue?: WhiteBgJobQueue
}

function publish(
  deps: Deps,
  type: RealtimeEventTypeName,
  data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
): Promise<void> {
  const event = {
    type,
    jobId: deps.payload.jobId,
    projectId: deps.payload.projectId,
    payload: data,
  }
  return Promise.all([
    deps.sse.publish(deps.sse.channelForJob(deps.payload.jobId), event),
    deps.sse.publish(deps.sse.channelForUser(deps.payload.userId), event),
  ]).then(() => undefined)
}

async function forgetHot(deps: Deps): Promise<void> {
  try {
    await deps.hot.invalidateMany(
      { orgId: deps.payload.orgId, projectId: deps.payload.projectId },
      [HotResource.jobs, HotResource.workbench],
    )
  } catch {
    /* hot keys expire on their own */
  }
}

/** Progress only moves forward, and only while the job is still active. */
async function advanceProgress(
  deps: Deps,
  progress: number,
): Promise<boolean> {
  const updated = await deps.db
    .update(jobs)
    .set({
      status: 'running',
      progress: sql`GREATEST(${jobs.progress}, ${progress})`,
      updatedAt: new Date(),
    })
    .where(and(eq(jobs.id, deps.payload.jobId), inArray(jobs.status, [...ACTIVE])))
    .returning({ id: jobs.id })
  return updated.length > 0
}

function pipelineCtx(deps: Deps, input: unknown): GenerationPipelineContext {
  if (!deps.objects || !deps.channels) {
    throw new Error('白底图需要对象存储和渠道运行时')
  }
  return {
    jobId: deps.payload.jobId,
    orgId: deps.payload.orgId,
    projectId: deps.payload.projectId,
    userId: deps.payload.userId,
    module: deps.payload.module,
    feature: deps.payload.feature,
    input: input as GenerationPipelineContext['input'],
    costPoints: deps.payload.costPoints,
    providerKey: deps.payload.providerKey,
    onEvent: async () => undefined,
    objects: deps.objects,
    channels: deps.channels,
  }
}

async function failWhiteBg(deps: Deps, err: unknown, angles: readonly string[]): Promise<void> {
  const message = err instanceof Error ? err.message : '白底图失败'
  await settleQueueFailedJob({
    db: deps.db,
    wallet: deps.wallet,
    sse: deps.sse,
    redis: deps.redis,
    jobId: deps.payload.jobId,
    reason: message,
  })
  if (deps.queue) {
    await Promise.all(
      angles.map(async (angle) => {
        try {
          await deps.queue!.remove(whiteBgAngleBullId(deps.payload.jobId, angle))
        } catch {
          /* active or already gone */
        }
      }),
    )
  }
  await deleteWhiteBgPrepared(deps.redis, deps.payload.jobId).catch(() => undefined)
  await forgetHot(deps)
}

async function jobStillActive(deps: Deps): Promise<boolean> {
  const [row] = await deps.db
    .select({ status: jobs.status })
    .from(jobs)
    .where(eq(jobs.id, deps.payload.jobId))
    .limit(1)
  return row != null && (ACTIVE as readonly string[]).includes(row.status)
}

/** Recognition message: one dossier, then one queue message per angle. */
export async function processWhiteBgRecognize(deps: Deps): Promise<void> {
  let angles: string[] = []
  try {
    const input = parseWhiteBgJobInput(deps.payload.input)
    angles = input.angles
    if (!deps.queue) throw new Error('白底图分发需要队列')
    const owned = await advanceProgress(deps, 5)
    if (!owned) return
    await publish(deps, RealtimeEventType.JobProgress, { progress: 5 })
    await forgetHot(deps)

    const prepared = await recognizeWhiteBg(pipelineCtx(deps, input), input)
    await saveWhiteBgPrepared(deps.redis, deps.payload.jobId, {
      ...prepared,
      angles: input.angles,
    })
    for (const angle of input.angles) {
      await deps.queue.add(
        'execute',
        {
          ...deps.payload,
          whiteBg: { phase: 'angle', angle },
        },
        {
          jobId: whiteBgAngleBullId(deps.payload.jobId, angle),
          removeOnComplete: 1000,
          removeOnFail: 5000,
          attempts: 1,
        },
      )
    }
    const opened = await advanceProgress(deps, WHITE_BG_GENERATE_PROGRESS)
    if (opened) {
      await publish(deps, RealtimeEventType.JobProgress, {
        progress: WHITE_BG_GENERATE_PROGRESS,
      })
      await forgetHot(deps)
    }
  } catch (err) {
    await failWhiteBg(deps, err, angles)
  }
}

/** One angle message. The parent succeeds only when every angle has an output. */
export async function processWhiteBgAngle(deps: Deps): Promise<void> {
  const step = deps.payload.whiteBg
  const angle = step?.phase === 'angle' ? step.angle : ''
  let angles: string[] = []
  try {
    if (!isWhiteBgAngleId(angle)) throw new Error('角度无效')
    const input = parseWhiteBgJobInput(deps.payload.input)
    angles = input.angles
    if (!input.angles.includes(angle)) throw new Error('角度不在本次任务里')
    if (!(await jobStillActive(deps))) return

    const prepared = await loadWhiteBgPrepared(deps.redis, deps.payload.jobId)
    if (!prepared || prepared.refs.length < 1) {
      throw new Error('识图档案已失效，请重新提交')
    }
    if (await angleAlreadyStored(deps, angle)) {
      await maybeFinish(deps, input.angles.length)
      return
    }

    const rendered = await renderWhiteBgAngle(
      pipelineCtx(deps, input),
      input,
      prepared,
      angle,
    )
    if (!(await jobStillActive(deps))) return
    if (await angleAlreadyStored(deps, angle)) {
      await maybeFinish(deps, whiteBgBillableAngleCount(input))
      return
    }
    await insertOutput(deps, rendered.output)
    await maybeFinish(deps, whiteBgBillableAngleCount(input))
  } catch (err) {
    await failWhiteBg(deps, err, angles)
  }
}

async function angleAlreadyStored(deps: Deps, angle: WhiteBgAngleId): Promise<boolean> {
  const rows = await deps.db
    .select({ meta: jobOutputs.meta })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  return rows.some((row) => {
    const meta = row.meta
    return Boolean(meta && typeof meta === 'object' && meta.angle === angle)
  })
}

async function insertOutput(
  deps: Deps,
  output: Awaited<ReturnType<typeof renderWhiteBgAngle>>['output'],
): Promise<void> {
  let thumbObjectKey: string | null = null
  if (output.objectKey && deps.objects) {
    thumbObjectKey = await ensureObjectThumb(deps.objects, output.objectKey)
  }
  await deps.db.insert(jobOutputs).values({
    id: output.id,
    jobId: deps.payload.jobId,
    kind: output.kind,
    url: output.url ?? null,
    objectKey: output.objectKey ?? null,
    thumbObjectKey,
    bucket: output.bucket ?? null,
    mimeType: output.mimeType ?? null,
    width: output.width ?? null,
    height: output.height ?? null,
    durationMs: output.durationMs ?? null,
    meta: output.meta ?? null,
  })
}

async function maybeFinish(deps: Deps, expected: number): Promise<void> {
  const [counted] = await deps.db
    .select({ n: count() })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  const done = Number(counted?.n ?? 0)
  const progress = Math.min(
    99,
    WHITE_BG_GENERATE_PROGRESS +
      Math.round((90 * Math.min(done, expected)) / Math.max(expected, 1)),
  )
  const moved = await advanceProgress(deps, progress)
  if (!moved) return
  await publish(deps, RealtimeEventType.JobProgress, { progress })
  await forgetHot(deps)
  if (done < expected) return

  const claimed = await deps.db
    .update(jobs)
    .set({
      status: 'succeeded',
      progress: 100,
      providerKey: 'apimart',
      providerRef: 'apimart',
      updatedAt: new Date(),
    })
    .where(and(eq(jobs.id, deps.payload.jobId), inArray(jobs.status, [...ACTIVE])))
    .returning({ id: jobs.id })
  if (!claimed[0]) return

  const ledger = jobLedgerLabels(deps.payload.module, deps.payload.feature)
  await deps.wallet.commitJobDebit({
    orgId: deps.payload.orgId,
    userId: deps.payload.userId,
    cost: deps.payload.costPoints,
    jobId: deps.payload.jobId,
    reason: ledger.projectName,
    category: ledger.category,
  })
  const stored = await deps.db
    .select({ id: jobOutputs.id })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  await publish(deps, RealtimeEventType.JobSucceeded, {
    outputIds: stored.map((row) => row.id),
  })
  await clearInflight(deps.redis, deps.payload.jobId)
  await deleteWhiteBgPrepared(deps.redis, deps.payload.jobId).catch(() => undefined)
  await forgetHot(deps)
}
