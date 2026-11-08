import { eq } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  RealtimeEventType,
  parseEffectgenJobInput,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Db } from '../infra/pg.js'
import { newId } from '../infra/ids.js'
import type { ObjectStorePort } from '../infra/object-store.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ChannelService } from '../modules/channels/catalog/channel-service.js'
import { getPipeline } from '../modules/generation/index.js'
import type { ProviderRegistry } from '../modules/providers/port.js'
import type { ProviderExecuteResult } from '../modules/providers/port.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'

/**
 * Process one job: Stub/channel ProviderPort OR effectgen pipeline → PG → SSE → quota.
 * Must not import concrete channel SDKs in the imagegen path — only ProviderPort.
 * effectgen is a multi-stage pipeline (DeepSeek → Banana/GPT) and must not fold into imagegen.
 * SSE kinds/payloads must match `@vertexidea/shared` realtime contracts.
 */
export async function processJob(deps: {
  db: Db
  wallet: WalletService
  providers: ProviderRegistry
  sse: SseHub
  payload: JobQueuePayload
  /** Required for effectgen pipeline ObjectStore writes. */
  objects?: ObjectStorePort
  /** Required for effectgen channel runtime (DeepSeek + APIMart). */
  channels?: ChannelService
}): Promise<void> {
  const { db, wallet, providers, sse, payload } = deps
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
  }

  await db
    .update(jobs)
    .set({ status: 'running', progress: 1, updatedAt: new Date() })
    .where(eq(jobs.id, jobId))
  await publish(RealtimeEventType.JobProgress, { progress: 1 })

  try {
    const result =
      payload.module === 'effectgen'
        ? await executeEffectgen(deps, publish)
        : await executeViaProvider(deps, publish)

    const outputIds: string[] = []
    for (const out of result.outputs) {
      const id = out.id || newId('out')
      outputIds.push(id)
      await db.insert(jobOutputs).values({
        id,
        jobId,
        kind: out.kind,
        // Keep url (may be signed or data:) as display fallback when API
        // process cannot re-sign (e.g. MemoryObjectStore is per-process).
        url: out.url ?? null,
        objectKey: out.objectKey ?? null,
        bucket: out.bucket ?? null,
        mimeType: out.mimeType ?? null,
        width: out.width ?? null,
        height: out.height ?? null,
        durationMs: out.durationMs ?? null,
        meta: out.meta ?? null,
      })
    }

    await db
      .update(jobs)
      .set({
        status: 'succeeded',
        progress: 100,
        providerKey:
          payload.module === 'effectgen'
            ? 'apimart'
            : (providers.get(payload.providerKey).key ?? null),
        providerRef: result.providerRef ?? null,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, jobId))

    await wallet.commitJobDebit({
      orgId,
      userId,
      cost: costPoints,
      jobId,
      reason: `Job debit ${payload.module}/${payload.feature}`,
      category:
        payload.module === 'videogen'
          ? 'videogen'
          : payload.module === 'effectgen'
            ? 'vertex_imagine'
            : payload.module === 'imagegen'
              ? 'imagegen'
              : 'job',
    })

    await publish(RealtimeEventType.JobSucceeded, { outputIds })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Job failed'
    await db
      .update(jobs)
      .set({
        status: 'failed',
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, jobId))

    await wallet.rollbackJobReserve({ orgId, cost: costPoints })
    await publish(RealtimeEventType.JobFailed, { errorMessage: message })
  }
}

async function executeViaProvider(
  deps: {
    db: Db
    providers: ProviderRegistry
    payload: JobQueuePayload
  },
  publish: (
    type: RealtimeEventTypeName,
    data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
  ) => Promise<void>,
): Promise<ProviderExecuteResult> {
  const { db, providers, payload } = deps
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
      if (ev.progress != null) {
        await db
          .update(jobs)
          .set({
            progress: ev.progress,
            status: 'running',
            updatedAt: new Date(),
          })
          .where(eq(jobs.id, jobId))
        await publish(RealtimeEventType.JobProgress, {
          progress: ev.progress,
        })
      }
    },
  })
}

async function executeEffectgen(
  deps: {
    db: Db
    payload: JobQueuePayload
    objects?: ObjectStorePort
    channels?: ChannelService
  },
  publish: (
    type: RealtimeEventTypeName,
    data: JobProgressPayload | JobSucceededPayload | JobFailedPayload,
  ) => Promise<void>,
): Promise<ProviderExecuteResult> {
  const { db, payload, objects, channels } = deps
  if (!objects || !channels) {
    throw new Error('effectgen pipeline requires objects + channels in worker')
  }

  // Parse/validate — create already checked, but worker re-validates
  const input = parseEffectgenJobInput(payload.input)
  const feature = input.feature ?? payload.feature ?? 'effect'
  const pipeline = getPipeline(feature)

  return pipeline.execute({
    jobId: payload.jobId,
    orgId: payload.orgId,
    projectId: payload.projectId,
    userId: payload.userId,
    module: payload.module,
    feature,
    input: { ...input, feature: feature as 'effect' | 'boots' },
    costPoints: payload.costPoints,
    providerKey: payload.providerKey,
    objects,
    channels,
    onEvent: async (ev) => {
      if (ev.progress != null) {
        await db
          .update(jobs)
          .set({
            progress: ev.progress,
            status: 'running',
            updatedAt: new Date(),
          })
          .where(eq(jobs.id, payload.jobId))
        await publish(RealtimeEventType.JobProgress, {
          progress: ev.progress,
        })
      }
    },
  })
}
