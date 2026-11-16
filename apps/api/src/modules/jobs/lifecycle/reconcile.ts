import { Job, type Queue } from 'bullmq'
import { eq } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import { whiteBgDeliverySlots } from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import type { Db } from '../../../infra/pg.js'
import type { ReadCache } from '../../../infra/read-cache.js'
import type { WalletService } from '../../billing/wallet-service.js'
import type { SseHub } from '../../realtime/sse-hub.js'
import {
  loadModelWhitePrepared,
  modelWhiteFanoutPresence,
  modelWhitePoseBullIdCandidates,
} from '../../generation/model-white-fanout.js'
import {
  loadWhiteBgPrepared,
  whiteBgAngleBullIdCandidates,
  whiteBgFanoutPresence,
} from '../../generation/white-bg-fanout.js'
import type { JobQueuePayload } from '../job-service.js'
import {
  clearInflight,
  listInflightIds,
  queuePresence,
} from './inflight.js'
import { forgetJobLive, readJobLives } from './live.js'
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

async function inspectPresence(
  deps: ReconcileTickDeps,
  jobId: string,
  now: number,
): Promise<{ presence: QueuePresence; ageMs: number | null; pgStatus: string }> {
  const prepared = await loadWhiteBgPrepared(deps.redis, jobId)
  if (prepared && prepared.angles.length > 0) {
    const slots = whiteBgDeliverySlots(
      prepared.angles,
      prepared.rounds ?? 1,
    )
    const states = await Promise.all(
      slots.map(async (slot) => {
        let child: Job | undefined
        for (const id of whiteBgAngleBullIdCandidates(
          jobId,
          slot.angle,
          slot.round,
        )) {
          child = await Job.fromId(deps.queue, id)
          if (child) break
        }
        if (!child) return 'absent' as const
        return queuePresence(await child.getState())
      }),
    )
    const childPresence = whiteBgFanoutPresence(states)
    if (childPresence) {
      return { presence: childPresence, ageMs: null, pgStatus: 'queued' }
    }
  }

  const modelPrepared = await loadModelWhitePrepared(deps.redis, jobId)
  if (modelPrepared && modelPrepared.poses.length > 0) {
    const states = await Promise.all(
      modelPrepared.poses.map(async (pose) => {
        let child: Job | undefined
        for (const id of modelWhitePoseBullIdCandidates(jobId, pose)) {
          child = await Job.fromId(deps.queue, id)
          if (child) break
        }
        if (!child) return 'absent' as const
        return queuePresence(await child.getState())
      }),
    )
    const childPresence = modelWhiteFanoutPresence(states)
    if (childPresence) {
      return { presence: childPresence, ageMs: null, pgStatus: 'queued' }
    }
  }

  const [row] = await deps.db
    .select({
      updatedAt: jobs.updatedAt,
      status: jobs.status,
      createdAt: jobs.createdAt,
    })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1)

  const pgStatus = row?.status ?? 'failed'

  const bull = await Job.fromId(deps.queue, jobId)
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
      ageMs: now - row.updatedAt.getTime(),
      pgStatus,
    }
  }

  const presence = queuePresence(await bull.getState())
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
    const inspected = await inspectPresence(deps, jobId, now)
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
