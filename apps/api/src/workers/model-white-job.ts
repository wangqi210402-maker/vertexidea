import { and, count, eq, inArray } from 'drizzle-orm'
import { jobOutputs, jobs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  MODEL_WHITE_GENERATE_PROGRESS,
  RealtimeEventType,
  jobLedgerLabels,
  modelWhiteBillablePoseCount,
  modelWhiteDeliveryPoses,
  parseModelWhiteJobInput,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { rememberFinishedJob } from '../modules/system/job-window.js'
import type { Db } from '../infra/pg.js'
import { resolveStillImageThumb } from '../infra/image-thumb.js'
import { withMediaIngest } from '../infra/media-ingest.js'
import type { ObjectStorePort } from '../infra/object-store.js'
import { HotResource, type ReadCache } from '../infra/read-cache.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ChannelService } from '../modules/channels/catalog/channel-service.js'
import {
  deleteModelWhitePrepared,
  loadModelWhitePrepared,
  modelWhiteCancelPoseIds,
  modelWhitePoseBullId,
  modelWhitePoseBullIdCandidates,
  saveModelWhitePrepared,
} from '../modules/generation/model-white-fanout.js'
import {
  recognizeModelWhite,
  renderModelWhitePose,
  writeModelWhiteStills,
} from '../modules/generation/pipelines/model-white.js'
import type { GenerationPipelineContext } from '../modules/generation/types.js'
import {
  clearOpenRuntime,
  markExecuting,
  rememberPipelineMessage,
  rememberTimeline,
  reportProgress,
  settleQueueFailedJob,
} from '../modules/jobs/lifecycle/index.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import type { WhiteBgJobQueue } from './white-bg-job.js'

const ACTIVE = ['queued', 'running'] as const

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

async function advanceProgress(deps: Deps, progress: number): Promise<boolean> {
  if (!(await jobStillActive(deps))) return false
  await reportProgress(deps.redis, deps.payload.jobId, progress)
  return true
}

function pipelineCtx(deps: Deps, input: unknown): GenerationPipelineContext {
  if (!deps.objects || !deps.channels) {
    throw new Error('白底模特需要对象存储和渠道运行时')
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
    onEvent: async (ev) => {
      if (ev.message) {
        await rememberPipelineMessage(deps.db, deps.payload.jobId, ev.message, {
          progress: ev.progress ?? undefined,
        })
      }
      if (ev.progress != null) {
        await reportProgress(deps.redis, deps.payload.jobId, ev.progress)
        await publish(deps, RealtimeEventType.JobProgress, {
          progress: ev.progress,
        })
      }
    },
    objects: deps.objects,
    channels: deps.channels,
  }
}

async function failModelWhite(deps: Deps, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : '白底模特失败'
  await settleQueueFailedJob({
    db: deps.db,
    wallet: deps.wallet,
    sse: deps.sse,
    redis: deps.redis,
    hot: deps.hot,
    jobId: deps.payload.jobId,
    reason: message,
  })
  if (deps.queue) {
    await Promise.all(
      modelWhiteCancelPoseIds().map(async (pose) => {
        for (const id of modelWhitePoseBullIdCandidates(
          deps.payload.jobId,
          pose,
        )) {
          try {
            await deps.queue!.remove(id)
          } catch {
            /* active or already gone */
          }
        }
      }),
    )
  }
  await deleteModelWhitePrepared(deps.redis, deps.payload.jobId).catch(() => undefined)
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

/** Recognition message: shoe dossier, one prompt pass, then one queue message per still. */
export async function processModelWhiteRecognize(deps: Deps): Promise<void> {
  try {
    await markExecuting(deps.redis, deps.payload.jobId, 1)
    await rememberTimeline(deps.db, {
      jobId: deps.payload.jobId,
      step: JobTimelineStep.WorkerClaimed,
      phase: JobTimelinePhase.Started,
      message: 'Worker 领取任务',
    })
    const input = parseModelWhiteJobInput(deps.payload.input)
    if (!deps.queue) throw new Error('白底模特分发需要队列')
    const owned = await advanceProgress(deps, 5)
    if (!owned) return
    await publish(deps, RealtimeEventType.JobProgress, { progress: 5 })

    const prepared = await recognizeModelWhite(pipelineCtx(deps, input), input)
    const written = await writeModelWhiteStills(
      pipelineCtx(deps, input),
      input,
      prepared.dossier,
    )
    const poses = modelWhiteDeliveryPoses(input)
    const stills = written.filter((still) => poses.includes(still.id))
    if (stills.length !== poses.length) throw new Error('姿势无效')
    await saveModelWhitePrepared(deps.redis, deps.payload.jobId, {
      ...prepared,
      stills,
    })
    for (const still of stills) {
      await deps.queue.add(
        'execute',
        {
          ...deps.payload,
          modelWhite: { phase: 'pose', pose: still.id },
        },
        {
          jobId: modelWhitePoseBullId(deps.payload.jobId, still.id),
          removeOnComplete: 1000,
          removeOnFail: 5000,
          attempts: 1,
        },
      )
    }
    const opened = await advanceProgress(deps, MODEL_WHITE_GENERATE_PROGRESS)
    if (opened) {
      await publish(deps, RealtimeEventType.JobProgress, {
        progress: MODEL_WHITE_GENERATE_PROGRESS,
      })
    }
  } catch (err) {
    await failModelWhite(deps, err)
  }
}

/** One still. The parent succeeds only when every written pose has an output. */
export async function processModelWhitePose(deps: Deps): Promise<void> {
  const step = deps.payload.modelWhite
  const pose = step?.phase === 'pose' ? step.pose : ''
  try {
    const input = parseModelWhiteJobInput(deps.payload.input)
    if (input.onlyPose && pose !== input.onlyPose) return
    if (!modelWhiteDeliveryPoses(input).includes(pose)) throw new Error('姿势无效')
    if (!(await jobStillActive(deps))) return

    const prepared = await loadModelWhitePrepared(deps.redis, deps.payload.jobId)
    const still = prepared?.stills.find((item) => item.id === pose)
    if (!prepared || prepared.refs.length < 2 || !still) {
      throw new Error('识图档案已失效，请重新提交')
    }
    if (await poseAlreadyStored(deps, pose)) {
      await maybeFinish(deps)
      return
    }

    const rendered = await renderModelWhitePose(
      pipelineCtx(deps, input),
      input,
      prepared,
      still,
    )
    if (!(await jobStillActive(deps))) return
    if (await poseAlreadyStored(deps, pose)) {
      await maybeFinish(deps)
      return
    }
    await insertOutput(deps, rendered.output)
    await maybeFinish(deps)
  } catch (err) {
    await failModelWhite(deps, err)
  }
}

async function poseAlreadyStored(deps: Deps, pose: string): Promise<boolean> {
  const rows = await deps.db
    .select({ meta: jobOutputs.meta })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  return rows.some((row) => {
    const meta = row.meta
    return Boolean(meta && typeof meta === 'object' && meta.pose === pose)
  })
}

async function insertOutput(
  deps: Deps,
  output: Awaited<ReturnType<typeof renderModelWhitePose>>['output'],
): Promise<void> {
  let thumbObjectKey: string | null = null
  if (output.objectKey && deps.objects) {
    thumbObjectKey = await withMediaIngest(() =>
      resolveStillImageThumb(deps.objects!, output.objectKey!, null),
    )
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
  if (output.objectKey) {
    await rememberTimeline(deps.db, {
      jobId: deps.payload.jobId,
      step: JobTimelineStep.PersistTos,
      phase: JobTimelinePhase.Succeeded,
      message: '写入对象存储',
      detail: output.meta ?? null,
    })
  }
}

async function maybeFinish(deps: Deps): Promise<void> {
  const expected = modelWhiteBillablePoseCount(deps.payload.input)
  const [counted] = await deps.db
    .select({ n: count() })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  const done = Number(counted?.n ?? 0)
  const progress = Math.min(
    99,
    MODEL_WHITE_GENERATE_PROGRESS +
      Math.round((90 * Math.min(done, expected)) / Math.max(expected, 1)),
  )
  const moved = await advanceProgress(deps, progress)
  if (!moved) return
  await publish(deps, RealtimeEventType.JobProgress, { progress })
  if (done < expected) return

  const ledger = jobLedgerLabels(deps.payload.module, deps.payload.feature)
  let enqueuedAt: Date | null = null
  const finishedAt = new Date()
  const charged = await deps.wallet.commitJobDebit(
    {
      orgId: deps.payload.orgId,
      userId: deps.payload.userId,
      cost: deps.payload.costPoints,
      jobId: deps.payload.jobId,
      reason: ledger.projectName,
      category: ledger.category,
    },
    async (tx) => {
      const claimed = await tx
        .update(jobs)
        .set({
          status: 'succeeded',
          progress: 100,
          providerKey: 'apimart',
          providerRef: 'apimart',
          updatedAt: finishedAt,
        })
        .where(
          and(
            eq(jobs.id, deps.payload.jobId),
            inArray(jobs.status, [...ACTIVE]),
          ),
        )
        .returning({ id: jobs.id, createdAt: jobs.createdAt })
      enqueuedAt = claimed[0]?.createdAt ?? null
      return Boolean(claimed[0])
    },
  )
  if (!charged) return
  if (enqueuedAt) {
    await rememberFinishedJob(deps.redis, {
      jobId: deps.payload.jobId,
      status: 'succeeded',
      createdAt: enqueuedAt,
      finishedAt,
    })
  }
  const stored = await deps.db
    .select({ id: jobOutputs.id })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  await publish(deps, RealtimeEventType.JobSucceeded, {
    outputIds: stored.map((row) => row.id),
  })
  await rememberTimeline(deps.db, {
    jobId: deps.payload.jobId,
    step: JobTimelineStep.NotifiedUi,
    phase: JobTimelinePhase.Succeeded,
    message: '已推送用户界面',
  })
  await rememberTimeline(deps.db, {
    jobId: deps.payload.jobId,
    step: JobTimelineStep.Finished,
    phase: JobTimelinePhase.Succeeded,
    message: '结束',
  })
  await clearOpenRuntime(deps.redis, deps.payload.jobId)
  await deleteModelWhitePrepared(deps.redis, deps.payload.jobId).catch(
    () => undefined,
  )
  await forgetHot(deps)
}
