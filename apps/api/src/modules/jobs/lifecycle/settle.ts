import { and, eq, inArray } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import {
  JobTimelinePhase,
  JobTimelineStep,
  RealtimeEventType,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import type { Db } from '../../../infra/pg.js'
import { HotResource, type ReadCache } from '../../../infra/read-cache.js'
import type { WalletService } from '../../billing/wallet-service.js'
import type { SseHub } from '../../realtime/sse-hub.js'
import { localizeFailureForUser } from '../error-localize.js'
import { rememberFinishedJob } from '../../system/job-window.js'
import { clearInflight } from './inflight.js'
import { forgetJobLive } from './live.js'
import { rememberTimeline } from './timeline.js'

/**
 * BullMQ sets this on `defa` once stalledCount exceeds maxStalledCount,
 * then fails the job on the next pickup without calling the processor.
 */
export const QUEUE_STALL_LIMIT_REASON = 'job stalled more than allowable limit'

const ACTIVE_STATUSES = ['queued', 'running'] as const

export type QueueFailRow = {
  id: string
  orgId: string
  projectId: string
  userId: string
  costPoints: number
}

export type SettleQueueFailureResult = 'settled' | 'skipped'

/**
 * Bull emits `failed` for retries as well as terminal failures.
 * A stall past the limit is an UnrecoverableError, so it is always terminal.
 */
export function isTerminalBullFailure(
  job:
    | {
        id?: string | null
        finishedOn?: number | null
        failedReason?: string | null
      }
    | undefined,
  err?: { message?: string } | null,
): boolean {
  if (!job?.id) return false
  if (typeof job.finishedOn === 'number' && job.finishedOn > 0) return true
  const reason = `${err?.message ?? ''}\n${job.failedReason ?? ''}`
  return reason.includes(QUEUE_STALL_LIMIT_REASON)
}

/** Progress is intentionally absent — leave the last reported percent. */
export function failedStatusPatch(reason: string, now: Date = new Date()) {
  return {
    status: 'failed' as const,
    errorMessage: queueTerminalFailureMessage(reason),
    updatedAt: now,
  }
}

const KNOWN_ENGLISH_FAILURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^aborted$/i, '已中止'],
  [/^Job failed$/i, '任务失败'],
  [/apimart channel disabled or missing API key/i, 'apimart 通道未启用或缺少密钥'],
  [/deepseek channel disabled or missing API key/i, 'deepseek 通道未启用或缺少密钥'],
  [/DeepSeek channel runtime missing/i, 'DeepSeek 通道运行时未配置'],
  [/batch parent jobs are not executable/i, '批次父任务不可执行'],
]

export function queueTerminalFailureMessage(reason: string): string {
  const text = reason.trim()
  if (text.includes(QUEUE_STALL_LIMIT_REASON)) {
    return '任务已中断：工作进程失联超过允许次数，请重新发起'
  }
  for (const [re, zh] of KNOWN_ENGLISH_FAILURES) {
    if (re.test(text)) return zh
  }
  return text || '任务失败'
}

/**
 * Move a still-active job row to failed and release its quota once.
 *
 * The conditional update is the exactly-once gate. A second caller — the
 * catch path, the BullMQ failed event, or the Redis reconciler — sees zero
 * rows and does not roll the reserve back again. The inflight id is removed
 * only after that decision, including when the row was already terminal.
 */
export async function settleQueueFailedJob(deps: {
  db: Db
  wallet: Pick<WalletService, 'rollbackJobReserve'>
  sse?: Pick<SseHub, 'publish' | 'channelForJob' | 'channelForUser'>
  redis?:
    | Pick<Redis, 'srem'>
    | {
        srem(key: string, member: string): Promise<unknown>
        del?(...keys: string[]): Promise<unknown>
      }
  /** Drop list caches once, then clear the live progress key. */
  hot?: ReadCache
  jobId: string
  reason: string
}): Promise<SettleQueueFailureResult> {
  const base = queueTerminalFailureMessage(deps.reason)
  const errorMessage = await localizeFailureForUser(base)
  const finishedAt = new Date()
  const updated = await deps.db
    .update(jobs)
    .set({
      status: 'failed',
      errorMessage,
      updatedAt: finishedAt,
    })
    .where(
      and(eq(jobs.id, deps.jobId), inArray(jobs.status, [...ACTIVE_STATUSES])),
    )
    .returning({
      id: jobs.id,
      orgId: jobs.orgId,
      projectId: jobs.projectId,
      userId: jobs.userId,
      costPoints: jobs.costPoints,
      createdAt: jobs.createdAt,
    })

  const row = updated[0]
  if (!row) {
    await releaseLive(deps.redis, deps.jobId)
    return 'skipped'
  }

  await deps.wallet.rollbackJobReserve({
    orgId: row.orgId,
    cost: row.costPoints,
  })

  if (deps.sse) {
    try {
      await publishQueueJobFailed(deps.sse, row, errorMessage)
      await rememberTimeline(deps.db, {
        jobId: row.id,
        step: JobTimelineStep.NotifiedUi,
        phase: JobTimelinePhase.Succeeded,
        message: '已推送用户界面',
      })
    } catch (err) {
      console.error(`[worker] job.failed notify ${row.id}`, err)
    }
  }

  await rememberTimeline(deps.db, {
    jobId: row.id,
    step: JobTimelineStep.Failed,
    phase: JobTimelinePhase.Failed,
    message: errorMessage,
    detail: errorMessage === base ? null : { source: base },
  })

  if (deps.hot) {
    try {
      await deps.hot.invalidateMany(
        { orgId: row.orgId, projectId: row.projectId },
        [HotResource.jobs, HotResource.workbench],
      )
    } catch {
      /* hot keys expire on their own */
    }
  }
  const writer = deps.redis
  if (
    row.createdAt instanceof Date &&
    writer &&
    'zadd' in writer &&
    'zremrangebyscore' in writer &&
    typeof writer.zadd === 'function' &&
    typeof writer.zremrangebyscore === 'function'
  ) {
    await rememberFinishedJob(
      {
        zadd: writer.zadd.bind(writer),
        zremrangebyscore: writer.zremrangebyscore.bind(writer),
      },
      {
        jobId: row.id,
        status: 'failed',
        createdAt: row.createdAt,
        finishedAt,
      },
    )
  }
  await releaseLive(deps.redis, deps.jobId)
  return 'settled'
}

async function releaseLive(
  redis:
    | {
        srem(key: string, member: string): Promise<unknown>
        del?(...keys: string[]): Promise<unknown>
      }
    | undefined,
  jobId: string,
): Promise<void> {
  if (!redis) return
  await clearInflight(redis, jobId)
  await forgetJobLive(redis, jobId)
}

async function publishQueueJobFailed(
  sse: Pick<SseHub, 'publish' | 'channelForJob' | 'channelForUser'>,
  row: QueueFailRow,
  errorMessage: string,
): Promise<void> {
  const event = {
    type: RealtimeEventType.JobFailed,
    jobId: row.id,
    projectId: row.projectId,
    payload: { errorMessage },
  }
  await sse.publish(sse.channelForJob(row.id), event)
  await sse.publish(sse.channelForUser(row.userId), event)
}
