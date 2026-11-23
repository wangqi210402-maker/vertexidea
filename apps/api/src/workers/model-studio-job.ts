import { and, count, eq, inArray } from 'drizzle-orm'
import { jobOutputs, jobs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  RealtimeEventType,
  jobLedgerLabels,
  parseModelStudioJobInput,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import type { Db } from '../infra/pg.js'
import { resolveStillImageThumb } from '../infra/image-thumb.js'
import { withMediaIngest } from '../infra/media-ingest.js'
import type { ObjectStorePort } from '../infra/object-store.js'
import { HotResource, type ReadCache } from '../infra/read-cache.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ChannelService } from '../modules/channels/catalog/channel-service.js'
import {
  deleteModelStudioPrepared,
  loadModelStudioPrepared,
  modelStudioStillBullId,
  modelStudioStillBullIdCandidates,
  saveModelStudioPrepared,
} from '../modules/generation/model-studio-fanout.js'
import { saveModelStudioLibrary } from '../modules/generation/pipelines/model-studio-library.js'
import {
  prepareModelStudioStills,
  renderModelStudioStill,
} from '../modules/generation/pipelines/model-studio.js'
import type { GenerationPipelineContext } from '../modules/generation/types.js'
import type { LibraryService } from '../modules/library/library-service.js'
import {
  clearOpenRuntime,
  markExecuting,
  touchJobBeat,
  rememberPipelineMessage,
  fillTimelineStep,
  rememberTimeline,
  reportProgress,
  settleQueueFailedJob,
} from '../modules/jobs/lifecycle/index.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'
import { rememberFinishedJob } from '../modules/system/job-window.js'
import type { ProviderOutput } from '../modules/providers/port.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import type { WhiteBgJobQueue } from './white-bg-job.js'

const ACTIVE = ['queued', 'running'] as const
const GENERATE_PROGRESS = 10

function outputKind(kind: string): ProviderOutput['kind'] {
  if (
    kind === 'video' ||
    kind === 'file' ||
    kind === 'json' ||
    kind === 'other'
  ) {
    return kind
  }
  return 'image'
}

type Deps = {
  db: Db
  wallet: WalletService
  sse: SseHub
  payload: JobQueuePayload
  redis: Redis
  objects?: ObjectStorePort
  channels?: ChannelService
  library?: LibraryService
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
      [HotResource.jobs, HotResource.workbench, HotResource.library],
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
    throw new Error('虚拟模特需要对象存储和渠道运行时')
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
    library: deps.library,
  }
}

async function failModelStudio(deps: Deps, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : '虚拟模特失败'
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
    let count = 0
    try {
      count = parseModelStudioJobInput(deps.payload.input).count
    } catch {
      count = 0
    }
    await Promise.all(
      Array.from({ length: count }, (_, index) => index).map(async (index) => {
        for (const id of modelStudioStillBullIdCandidates(
          deps.payload.jobId,
          index,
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
  await deleteModelStudioPrepared(deps.redis, deps.payload.jobId).catch(
    () => undefined,
  )
  await forgetHot(deps)
}

async function touchOpen(deps: Deps): Promise<void> {
  await touchJobBeat(deps.redis, deps.payload.jobId)
}

function pulseOpen(deps: Deps): () => void {
  const timer = setInterval(() => {
    void touchOpen(deps).catch(() => undefined)
  }, 20_000)
  timer.unref()
  return () => clearInterval(timer)
}

async function jobStillActive(deps: Deps): Promise<boolean> {
  const [row] = await deps.db
    .select({ status: jobs.status })
    .from(jobs)
    .where(eq(jobs.id, deps.payload.jobId))
    .limit(1)
  return row != null && (ACTIVE as readonly string[]).includes(row.status)
}

/** Prompt message: one identity set, then one queue message per still. */
export async function processModelStudioRecognize(deps: Deps): Promise<void> {
  try {
    await touchOpen(deps)
    await markExecuting(deps.redis, deps.payload.jobId, 1)
    await rememberTimeline(deps.db, {
      jobId: deps.payload.jobId,
      step: JobTimelineStep.WorkerClaimed,
      phase: JobTimelinePhase.Started,
      message: 'Worker 领取任务',
    })
    const input = parseModelStudioJobInput(deps.payload.input)
    if (!deps.queue) throw new Error('虚拟模特分发需要队列')
    const owned = await advanceProgress(deps, 5)
    if (!owned) return
    await publish(deps, RealtimeEventType.JobProgress, { progress: 5 })
    await rememberPipelineMessage(deps.db, deps.payload.jobId, '撰写提示词', {
      progress: 5,
    })

    const stills = await prepareModelStudioStills(pipelineCtx(deps, input), input)
    await saveModelStudioPrepared(deps.redis, deps.payload.jobId, { stills })
    await fillTimelineStep(deps.db, {
      jobId: deps.payload.jobId,
      step: '撰写提示词',
      phase: JobTimelinePhase.Succeeded,
      message: `已写好 ${stills.length} 条提示词`,
      detail: {
        stills: stills.map((still, index) => ({
          index,
          label: still.label,
          poseName: still.poseName,
          prompt: still.prompt,
        })),
      },
    })
    for (let index = 0; index < stills.length; index++) {
      await deps.queue.add(
        'execute',
        {
          ...deps.payload,
          modelStudio: { phase: 'still', index },
        },
        {
          jobId: modelStudioStillBullId(deps.payload.jobId, index),
          removeOnComplete: 1000,
          removeOnFail: 5000,
          attempts: 1,
        },
      )
    }
    const opened = await advanceProgress(deps, GENERATE_PROGRESS)
    if (opened) {
      await publish(deps, RealtimeEventType.JobProgress, {
        progress: GENERATE_PROGRESS,
      })
      await rememberPipelineMessage(
        deps.db,
        deps.payload.jobId,
        `已入队 ${stills.length} 张`,
        { progress: GENERATE_PROGRESS },
      )
    }
  } catch (err) {
    await failModelStudio(deps, err)
  }
}

/** One still message. The parent succeeds only when every still is stored. */
export async function processModelStudioStill(deps: Deps): Promise<void> {
  const step = deps.payload.modelStudio
  const index = step?.phase === 'still' ? step.index : -1
  try {
    if (!Number.isInteger(index) || index < 0) throw new Error('张数序号无效')
    const input = parseModelStudioJobInput(deps.payload.input)
    if (index >= input.count) throw new Error('张数序号不在本次任务里')
    if (!(await jobStillActive(deps))) return
    await touchOpen(deps)
    await publish(deps, RealtimeEventType.JobProgress, {
      progress: GENERATE_PROGRESS,
    })
    const stopPulse = pulseOpen(deps)
    try {
      const prepared = await loadModelStudioPrepared(
        deps.redis,
        deps.payload.jobId,
      )
      const built = prepared?.stills[index]
      if (!built) throw new Error('模特提示词已失效，请重新提交')
      if (await stillAlreadyStored(deps, index)) {
        await maybeFinish(deps)
        return
      }

      const rendered = await renderModelStudioStill(
        pipelineCtx(deps, input),
        input,
        built,
        index,
      )
      if (!(await jobStillActive(deps))) return
      if (await stillAlreadyStored(deps, index)) {
        await maybeFinish(deps)
        return
      }
      await insertOutput(deps, rendered.output)
      await maybeFinish(deps)
    } finally {
      stopPulse()
    }
  } catch (err) {
    await failModelStudio(deps, err)
  }
}

async function stillAlreadyStored(deps: Deps, index: number): Promise<boolean> {
  const rows = await deps.db
    .select({ meta: jobOutputs.meta })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  return rows.some((row) => {
    const meta = row.meta
    return Boolean(
      meta &&
        typeof meta === 'object' &&
        !Array.isArray(meta) &&
        meta.index === index,
    )
  })
}

async function insertOutput(deps: Deps, output: ProviderOutput): Promise<void> {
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
  const input = parseModelStudioJobInput(deps.payload.input)
  const expected = input.count
  const [counted] = await deps.db
    .select({ n: count() })
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  const done = Number(counted?.n ?? 0)
  const progress = Math.min(
    99,
    GENERATE_PROGRESS +
      Math.round((80 * Math.min(done, expected)) / Math.max(expected, 1)),
  )
  const moved = await advanceProgress(deps, progress)
  if (!moved) return
  await publish(deps, RealtimeEventType.JobProgress, { progress })
  if (done < expected) return

  const won = await deps.redis.set(
    `modelstudio:finish:${deps.payload.jobId}`,
    '1',
    'EX',
    24 * 60 * 60,
    'NX',
  )
  if (won !== 'OK') return

  if (!deps.library || !deps.objects) {
    throw new Error('虚拟模特入库需要库服务')
  }
  const storedRows = await deps.db
    .select()
    .from(jobOutputs)
    .where(eq(jobOutputs.jobId, deps.payload.jobId))
  const outputs: ProviderOutput[] = storedRows
    .map((row) => ({
      id: row.id,
      kind: outputKind(row.kind),
      url: row.url ?? undefined,
      objectKey: row.objectKey ?? undefined,
      bucket: row.bucket ?? undefined,
      mimeType: row.mimeType ?? undefined,
      width: row.width ?? undefined,
      height: row.height ?? undefined,
      durationMs: row.durationMs ?? undefined,
      meta:
        row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta)
          ? (row.meta as Record<string, unknown>)
          : undefined,
    }))
    .sort((a, b) => {
      const ai = typeof a.meta?.index === 'number' ? a.meta.index : 0
      const bi = typeof b.meta?.index === 'number' ? b.meta.index : 0
      return ai - bi
    })
  await saveModelStudioLibrary({
    library: deps.library,
    objects: deps.objects,
    orgId: deps.payload.orgId,
    projectId: deps.payload.projectId,
    userId: deps.payload.userId,
    name: input.name,
    categoryId: input.categoryId,
    outputs,
  })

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
  await publish(deps, RealtimeEventType.JobSucceeded, {
    outputIds: storedRows.map((row) => row.id),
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
  await deleteModelStudioPrepared(deps.redis, deps.payload.jobId).catch(
    () => undefined,
  )
  await forgetHot(deps)
}
