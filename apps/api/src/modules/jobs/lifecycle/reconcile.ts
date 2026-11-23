import { Job, type Queue } from 'bullmq'
import { eq } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import type { Redis } from 'ioredis'
import type { Db } from '../../../infra/pg.js'
import type { ReadCache } from '../../../infra/read-cache.js'
import type { WalletService } from '../../billing/wallet-service.js'
import type { SseHub } from '../../realtime/sse-hub.js'
import type { JobQueuePayload } from '../job-service.js'
import {
  fanoutChildIdGroups,
  fanoutDispatchBullId,
  overlayFanoutPresence,
  resolveFanoutPresence,
} from './fanout-presence.js'
import {
  clearInflight,
  listInflightIds,
  queuePresence,
} from './inflight.js'
import { forgetJobLive, readJobLives, type JobLive } from './live.js'
import { requeueMissingJob } from './requeue.js'
import { settleQueueFailedJob } from './settle.js'
import { deriveTruth } from './truth.js'
import type { QueuePresence } from './types.js'
import { parseWorkerHeartbeat, WORKER_HEARTBEAT_KEY } from '../../system/process-sample.js'

export type ReconcileTickDeps = {
  db: Db
  redis: Redis
  queue: Queue<JobQueuePayload>
  wallet: Pick<WalletService, 'rollbackJobReserve'>
  sse?: Pick<SseHub, 'publish' | 'channelForJob' | 'channelForUser'>
  hot?: ReadCache
  /** Optional: after settle, roll up batch parents. */
  afterSettle?: (jobId: string) => Promise<void>
  now?: number
}

async function readHeartbeatAgeMs(
  redis: Redis,
  now: number,
): Promise<number | null> {
  const raw = await redis.get(WORKER_HEARTBEAT_KEY)
  if (!raw) return null
  const parsed = parseWorkerHeartbeat(raw)
  if (!parsed) return null
  return Math.max(0, now - parsed.at)
}

async function childQueuePresence(
  deps: ReconcileTickDeps,
  idGroups: string[][],
): Promise<QueuePresence | null> {
  if (idGroups.length === 0) return null
  const states = await Promise.all(
    idGroups.map(async (ids) => {
      let child: Job | undefined
      for (const id of ids) {
        child = await Job.fromId(deps.queue, id)
        if (child) break
      }
      if (!child) return 'absent' as const
      return queuePresence(await child.getState())
    }),
  )
  return overlayFanoutPresence(states)
}

async function loadQueueMessage(
  deps: ReconcileTickDeps,
  jobId: string,
  dispatchId: string | null,
): Promise<Job | undefined> {
  const ids = dispatchId ? [jobId, dispatchId] : [jobId]
  let finished: Job | undefined
  for (const id of ids) {
    const bull = await Job.fromId(deps.queue, id)
    if (!bull) continue
    const state = queuePresence(await bull.getState())
    if (
      state === 'active' ||
      state === 'waiting' ||
      state === 'delayed' ||
      state === 'paused'
    ) {
      return bull
    }
    finished ??= bull
  }
  return finished
}

/** Age of a queue message that disappeared. Redis beat wins; otherwise the durable enqueue time. */
export function missingJobAgeMs(args: {
  now: number
  beatAt?: number | null
  createdAt: number
}): number {
  const beat = args.beatAt
  const anchor =
    typeof beat === 'number' && Number.isFinite(beat) ? beat : args.createdAt
  return Math.max(0, args.now - anchor)
}

async function inspectPresence(
  deps: ReconcileTickDeps,
  jobId: string,
  now: number,
  live: JobLive | null,
): Promise<{ presence: QueuePresence; ageMs: number | null; pgStatus: string }> {
  const [row] = await deps.db
    .select({
      status: jobs.status,
      createdAt: jobs.createdAt,
      feature: jobs.feature,
      input: jobs.input,
    })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1)

  const pgStatus = row?.status ?? 'failed'

  // Fan-out: the dispatch message is allowed to complete. Liveness is the
  // still messages named by the job row, not a Redis dossier.
  const groups = row ? fanoutChildIdGroups(row.feature, jobId, row.input) : []
  const childPresence = await childQueuePresence(deps, groups)
  if (childPresence) {
    return { presence: childPresence, ageMs: null, pgStatus }
  }

  const bull = await loadQueueMessage(
    deps,
    jobId,
    row ? fanoutDispatchBullId(jobId, row.feature) : null,
  )
  if (!bull) {
    if (
      !row ||
      row.status === 'failed' ||
      row.status === 'succeeded' ||
      row.status === 'cancelled' ||
      row.status === 'archived'
    ) {
      return { presence: 'missing', ageMs: null, pgStatus }
    }
    return {
      presence: 'missing',
      ageMs: missingJobAgeMs({
        now,
        beatAt: live?.beatAt,
        createdAt: row.createdAt.getTime(),
      }),
      pgStatus,
    }
  }

  let presence = queuePresence(await bull.getState())
  if (
    groups.length > 0 &&
    (presence === 'completed' || presence === 'failed')
  ) {
    const again = await childQueuePresence(deps, groups)
    const finishedAt =
      typeof bull.finishedOn === 'number' && bull.finishedOn > 0
        ? bull.finishedOn
        : now
    presence = resolveFanoutPresence({
      child: again,
      parent: presence,
      parentFinishedAgeMs: Math.max(0, now - finishedAt),
    })
  }
  let ageMs: number | null = null
  if (
    presence === 'waiting' ||
    presence === 'delayed' ||
    presence === 'paused'
  ) {
    const enqueued = bull.timestamp || row?.createdAt?.getTime() || now
    ageMs = Math.max(0, now - enqueued)
  }
  return { presence, ageMs, pgStatus }
}

/**
 * Single reconciler entry: scan inflight, deriveTruth, execute actions.
 * Safe to run from the API process (worker-down settle) and the worker.
 */
export async function reconcileTick(deps: ReconcileTickDeps): Promise<{
  scanned: number
  demoted: number
  settled: number
  requeued: number
  released: number
}> {
  const now = deps.now ?? Date.now()
  const heartbeatAgeMs = await readHeartbeatAgeMs(deps.redis, now)
  const ids = await listInflightIds(deps.redis)
  const lives = await readJobLives(deps.redis, ids)

  let demoted = 0
  let settled = 0
  let requeued = 0
  let released = 0

  for (const jobId of ids) {
    const inspected = await inspectPresence(
      deps,
      jobId,
      now,
      lives.get(jobId) ?? null,
    )
    const truth = deriveTruth({
      pgStatus: inspected.pgStatus,
      bullPresence: inspected.presence,
      ageMs: inspected.ageMs,
      workerHeartbeatAgeMs: heartbeatAgeMs,
      live: lives.get(jobId) ?? null,
    })

    switch (truth.action) {
      case 'keep':
        break
      case 'demote_live':
        await forgetJobLive(deps.redis, jobId)
        demoted += 1
        break
      case 'release':
        await clearInflight(deps.redis, jobId)
        await forgetJobLive(deps.redis, jobId)
        released += 1
        break
      case 'requeue': {
        const result = await requeueMissingJob({
          db: deps.db,
          queue: deps.queue,
          jobId,
        })
        if (result === 'absent' || result === 'terminal') {
          await clearInflight(deps.redis, jobId)
          await forgetJobLive(deps.redis, jobId)
          released += 1
        } else {
          requeued += 1
        }
        break
      }
      case 'settle_failed': {
        await settleQueueFailedJob({
          db: deps.db,
          wallet: deps.wallet,
          sse: deps.sse,
          redis: deps.redis,
          hot: deps.hot,
          jobId,
          reason: truth.reason ?? '任务失败',
        })
        settled += 1
        if (deps.afterSettle) {
          try {
            await deps.afterSettle(jobId)
          } catch (err) {
            console.error(`[lifecycle] afterSettle ${jobId}`, err)
          }
        }
        break
      }
      default:
        break
    }
  }

  return {
    scanned: ids.length,
    demoted,
    settled,
    requeued,
    released,
  }
}
