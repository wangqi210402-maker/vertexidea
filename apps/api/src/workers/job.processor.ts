import { eq } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  RealtimeEventType,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Db } from '../infra/pg.js'
import { newId } from '../infra/ids.js'
import type { WalletService } from '../modules/billing/wallet-service.js'
import type { ProviderRegistry } from '../modules/providers/port.js'
import type { SseHub } from '../modules/realtime/sse-hub.js'
import type { JobQueuePayload } from '../modules/jobs/job-service.js'

/**
 * Process one job: StubProvider progress → PG updates → SSE publish → quota commit/rollback.
 * Must not import concrete channel SDKs — only ProviderPort.
 * SSE kinds/payloads must match `@vertexidea/shared` realtime contracts.
 */
export async function processJob(deps: {
  db: Db
  wallet: WalletService
  providers: ProviderRegistry
  sse: SseHub
  payload: JobQueuePayload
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

  const provider = providers.get(payload.providerKey)

  try {
    const result = await provider.execute({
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
        providerKey: provider.key,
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
