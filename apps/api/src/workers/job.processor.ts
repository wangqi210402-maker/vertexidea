import { and, eq, inArray } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  RealtimeEventType,
  jobLedgerLabels,
  parseBuyerShowJobInput,
  parseEffectgenJobInput,
  parseModelStudioJobInput,
  parseModelWhiteJobInput,
  parseVideogenJobInput,
  parseWhiteBgJobInput,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Db } from '../infra/pg.js'
import { newId } from '../infra/ids.js'
import { resolveStillImageThumb } from '../infra/image-thumb.js'
import { resolveVideoPosterThumb } from '../infra/video-thumb.js'
import { withMediaIngest } from '../infra/media-ingest.js'
import type { ObjectStorePort } from '../infra/object-store.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ChannelService } from '../modules/channels/catalog/channel-service.js'
import type { LibraryService } from '../modules/library/library-service.js'
import { getPipeline } from '../modules/generation/index.js'
import { freshenJobInput } from '../modules/generation/upstream-object-url.js'
import type { ProviderRegistry } from '../modules/providers/port.js'
import type { ProviderExecuteResult } from '../modules/providers/port.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import type { Redis } from 'ioredis'
import { runWithJobUpstreamScope } from '../infra/upstream-claim.js'
import { rollupBatchAfterUnit } from '../modules/jobs/batch-rollup.js'
import { rememberFinishedJob } from '../modules/system/job-window.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'
import {
  clearOpenRuntime,
  markExecuting,
  rememberPipelineMessage,
  rememberTimeline,
  reportProgress,
  settleQueueFailedJob,
} from '../modules/jobs/lifecycle/index.js'
import { HotResource, type ReadCache } from '../infra/read-cache.js'
import {
  processBuyerShowRecognize,
  processBuyerShowShot,
} from './buyer-show-job.js'
import {
  processModelStudioRecognize,
  processModelStudioStill,
} from './model-studio-job.js'
import {
  processModelWhitePose,
  processModelWhiteRecognize,
} from './model-white-job.js'
import {
  processWhiteBgAngle,
  processWhiteBgRecognize,
  type WhiteBgJobQueue,
} from './white-bg-job.js'

async function withFreshObjectUrls<
  T extends { objects?: ObjectStorePort; payload: JobQueuePayload },
>(deps: T): Promise<T> {
  if (!deps.objects) return deps
  const input = await freshenJobInput(deps.objects, deps.payload.input, {
    orgId: deps.payload.orgId,
    projectId: deps.payload.projectId,
  })
  return { ...deps, payload: { ...deps.payload, input } }
}

/**
 * Process one job: Stub/channel ProviderPort OR generation pipeline → PG → SSE → quota.
 * Must not import concrete channel SDKs in the imagegen path — only ProviderPort.
 * effectgen / videogen shoe-swap are multi-stage pipelines and must not fold into raw ProviderPort.
 * SSE kinds/payloads must match `@vertexidea/shared` realtime contracts.
 */
async function processJobScoped(rawDeps: {
  db: Db
  wallet: WalletService
  providers: ProviderRegistry
  sse: SseHub
  payload: JobQueuePayload
  redis: Redis
  /** Required for effectgen pipeline ObjectStore writes. */
  objects?: ObjectStorePort
  /** Required for effectgen channel runtime (DeepSeek + APIMart). */
  channels?: ChannelService
  /** Writes finished virtual models into the library. */
  library?: LibraryService
  /** Drops job and workbench hot keys after a terminal status write. */
  hot: ReadCache
  /** Required for white-bg fan-out: enqueue and cancel per-angle messages. */
  queue?: WhiteBgJobQueue
}): Promise<void> {
  // Reference URLs in the stored input may be expired preview signatures.
  // Re-sign in memory for every phase. The job row keeps the original input.
  const deps = await withFreshObjectUrls(rawDeps)
  if (deps.payload.feature === 'white-bg' && deps.payload.whiteBg?.phase === 'recognize') {
    await processWhiteBgRecognize(deps)
    return
  }
  if (deps.payload.feature === 'white-bg' && deps.payload.whiteBg?.phase === 'angle') {
    await processWhiteBgAngle(deps)
    return
  }
  if (
    deps.payload.feature === 'model-white' &&
    deps.payload.modelWhite?.phase === 'recognize'
  ) {
    await processModelWhiteRecognize(deps)
    return
  }
  if (
    deps.payload.feature === 'model-white' &&
    deps.payload.modelWhite?.phase === 'pose'
  ) {
    await processModelWhitePose(deps)
    return
  }
  if (
    deps.payload.feature === 'buyer-show' &&
    deps.payload.buyerShow?.phase === 'recognize'
  ) {
    await processBuyerShowRecognize(deps)
    return
  }
  if (
    deps.payload.feature === 'buyer-show' &&
    deps.payload.buyerShow?.phase === 'shot'
  ) {
    await processBuyerShowShot(deps)
    return
  }
  if (deps.payload.feature === 'model-studio') {
    if (deps.payload.modelStudio?.phase === 'still') {
      await processModelStudioStill(deps)
    } else {
      await processModelStudioRecognize(deps)
    }
    return
  }
  const { db, wallet, providers, sse, payload, redis } = deps
  const { jobId, orgId, userId, costPoints } = payload

  const publish = async (
    type: RealtimeEventTypeName,
    data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
  ): Promise<void> => {
    const event = {
      type,
      jobId,
      projectId: payload.projectId,
      payload: data,
    }
    await sse.publish(sse.channelForJob(jobId), event)
    await sse.publish(sse.channelForUser(userId), event)
    // Child progress/terminal → roll up batch parent for task-center row.
    try {
      await rollupBatchAfterUnit({
        db,
        unitJobId: jobId,
        sse,
        hot: deps.hot,
        redis,
      })
    } catch (err) {
      console.error(`[jobs] batch rollup ${jobId}`, err)
    }
  }

  await markExecuting(redis, jobId, 1)
  await rememberTimeline(db, {
    jobId,
    step: JobTimelineStep.WorkerClaimed,
    phase: JobTimelinePhase.Started,
    message: 'Worker 领取任务',
  })
  await publish(RealtimeEventType.JobProgress, { progress: 1 })

  const usePipeline =
    payload.module === 'effectgen' ||
    payload.module === 'replicate' ||
    (payload.module === 'videogen' && payload.feature !== 'creative')

  try {
    const result = usePipeline
      ? await executeGenerationPipeline(deps, publish)
      : await executeViaProvider(deps, publish)

    const preparedOutputs: Array<{
      id: string
      thumbObjectKey: string | null
      out: (typeof result.outputs)[number]
    }> = []
    let persisted = false
    for (const out of result.outputs) {
      const id = out.id || newId('out')
      let thumbObjectKey: string | null = null
      if (out.objectKey && deps.objects) {
        if (out.kind === 'image') {
          thumbObjectKey = await withMediaIngest(() =>
            resolveStillImageThumb(deps.objects!, out.objectKey!, null),
          )
        } else if (out.kind === 'video') {
          thumbObjectKey = await withMediaIngest(() =>
            resolveVideoPosterThumb(deps.objects!, out.objectKey!, null),
          )
        }
      }
      if (out.objectKey) persisted = true
      preparedOutputs.push({ out, id, thumbObjectKey })
    }

    const ledger = jobLedgerLabels(payload.module, payload.feature)
    // Status, output rows, and the point debit commit together. A debit
    // failure rolls the success back so settleQueueFailedJob can still
    // release the reserve.
    let enqueuedAt: Date | null = null
    const finishedAt = new Date()
    const charged = await wallet.commitJobDebit(
      {
        orgId,
        userId,
        cost: costPoints,
        jobId,
        reason: ledger.projectName,
        category: ledger.category,
      },
      async (tx) => {
        const claimed = await tx
          .update(jobs)
          .set({
            status: 'succeeded',
            progress: 100,
            providerKey: usePipeline
              ? 'apimart'
              : (providers.get(payload.providerKey).key ?? null),
            providerRef: result.providerRef ?? null,
            updatedAt: finishedAt,
          })
          .where(
            and(
              eq(jobs.id, jobId),
              inArray(jobs.status, ['queued', 'running']),
            ),
          )
          .returning({ id: jobs.id, createdAt: jobs.createdAt })
        if (!claimed[0]) return false
        enqueuedAt = claimed[0].createdAt
        for (const item of preparedOutputs) {
          await tx.insert(jobOutputs).values({
            id: item.id,
            jobId,
            kind: item.out.kind,
            // Keep url (may be signed or data:) as display fallback when API
            // process cannot re-sign (e.g. MemoryObjectStore is per-process).
            url: item.out.url ?? null,
            objectKey: item.out.objectKey ?? null,
            thumbObjectKey: item.thumbObjectKey,
            bucket: item.out.bucket ?? null,
            mimeType: item.out.mimeType ?? null,
            width: item.out.width ?? null,
            height: item.out.height ?? null,
            durationMs: item.out.durationMs ?? null,
            meta: item.out.meta ?? null,
          })
        }
        return true
      },
    )
    if (!charged) {
      await forgetJobHot(deps)
      await clearOpenRuntime(redis, jobId)
      return
    }
    if (enqueuedAt) {
      await rememberFinishedJob(redis, {
        jobId,
        status: 'succeeded',
        createdAt: enqueuedAt,
        finishedAt,
      })
    }
    if (persisted) {
      await rememberTimeline(db, {
        jobId,
        step: JobTimelineStep.PersistTos,
        phase: JobTimelinePhase.Succeeded,
        message: '写入对象存储',
      })
    }

    await forgetJobHot(deps)
    await clearOpenRuntime(redis, jobId)
    await publish(RealtimeEventType.JobSucceeded, {
      outputIds: preparedOutputs.map((item) => item.id),
    })
    await rememberTimeline(db, {
      jobId,
      step: JobTimelineStep.NotifiedUi,
      phase: JobTimelinePhase.Succeeded,
      message: '已推送用户界面',
    })
    await rememberTimeline(db, {
      jobId,
      step: JobTimelineStep.Finished,
      phase: JobTimelinePhase.Succeeded,
      message: '结束',
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : '任务失败'
    await settleQueueFailedJob({
      db,
      wallet,
      sse,
      redis,
      hot: deps.hot,
      jobId,
      reason: message,
    })
    await forgetJobHot(deps)
    try {
      await rollupBatchAfterUnit({
        db,
        unitJobId: jobId,
        sse,
        hot: deps.hot,
        redis,
      })
    } catch (err) {
      console.error(`[jobs] batch rollup after fail ${jobId}`, err)
    }
  }
}

async function executeViaProvider(
  deps: {
    db: Db
    providers: ProviderRegistry
    payload: JobQueuePayload
    redis: Redis
  },
  publish: (
    type: RealtimeEventTypeName,
    data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
  ) => Promise<void>,
): Promise<ProviderExecuteResult> {
  const { db, providers, payload, redis } = deps
  const { jobId, orgId, userId, costPoints } = payload
  const provider = providers.get(payload.providerKey)

  return provider.execute({
    jobId,
    orgId,
    projectId: payload.projectId,
    userId,
    module: payload.module,
    feature: payload.feature,
    input: payload.input,
    costPoints,
    providerKey: payload.providerKey,
    onEvent: async (ev) => {
      if (ev.message) {
        await rememberPipelineMessage(db, jobId, ev.message, {
          progress: ev.progress ?? undefined,
        })
      }
      if (ev.progress != null) {
        await reportProgress(redis, jobId, ev.progress)
        await publish(RealtimeEventType.JobProgress, {
          progress: ev.progress,
        })
      }
    },
  })
}

async function executeGenerationPipeline(
  deps: {
    db: Db
    payload: JobQueuePayload
    objects?: ObjectStorePort
    channels?: ChannelService
    library?: LibraryService
    redis: Redis
  },
  publish: (
    type: RealtimeEventTypeName,
    data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
  ) => Promise<void>,
): Promise<ProviderExecuteResult> {
  const { db, payload, objects, channels, library, redis } = deps
  if (!objects || !channels) {
    throw new Error(
      `${payload.module} pipeline requires objects + channels in worker`,
    )
  }

  const input =
    payload.module === 'replicate'
      ? (payload.input as Record<string, unknown>)
      : payload.module === 'videogen'
        ? parseVideogenJobInput(payload.input)
        : payload.feature === 'white-bg'
          ? parseWhiteBgJobInput(payload.input)
          : payload.feature === 'model-white'
            ? parseModelWhiteJobInput(payload.input)
            : payload.feature === 'buyer-show'
              ? parseBuyerShowJobInput(payload.input)
              : payload.feature === 'model-studio'
                ? parseModelStudioJobInput(payload.input)
                : parseEffectgenJobInput(payload.input)

  const feature =
    payload.module === 'videogen'
      ? payload.feature || 'generate'
      : payload.module === 'replicate'
        ? payload.feature || 'generate'
        : ((input as { feature?: string }).feature ??
          payload.feature ??
          'effect')

  const pipeline = getPipeline(feature, payload.module)

  return pipeline.execute({
    jobId: payload.jobId,
    orgId: payload.orgId,
    projectId: payload.projectId,
    userId: payload.userId,
    module: payload.module,
    feature,
    input:
      payload.module === 'replicate' ||
      payload.module === 'videogen' ||
      payload.feature === 'white-bg' ||
      payload.feature === 'model-white' ||
      payload.feature === 'buyer-show' ||
      payload.feature === 'model-studio'
        ? input
        : {
            ...(input as ReturnType<typeof parseEffectgenJobInput>),
            feature: feature as 'effect' | 'boots',
          },
    costPoints: payload.costPoints,
    providerKey: payload.providerKey,
    objects,
    channels,
    library,
    db,
    onEvent: async (ev) => {
      if (ev.message) {
        await rememberPipelineMessage(db, payload.jobId, ev.message, {
          progress: ev.progress ?? undefined,
        })
      }
      if (ev.progress != null) {
        await reportProgress(redis, payload.jobId, ev.progress)
        await publish(RealtimeEventType.JobProgress, {
          progress: ev.progress,
        })
      }
    },
  })
}

export function processJob(
  deps: Parameters<typeof processJobScoped>[0],
): Promise<void> {
  return runWithJobUpstreamScope(
    { db: deps.db, jobId: deps.payload.jobId },
    () => processJobScoped(deps),
  )
}

async function forgetJobHot(deps: {
  hot: ReadCache
  payload: JobQueuePayload
}): Promise<void> {
  try {
    await deps.hot.invalidateMany(
      { orgId: deps.payload.orgId, projectId: deps.payload.projectId },
      [HotResource.jobs, HotResource.workbench],
    )
  } catch {
    /* hot keys expire on their own */
  }
}
