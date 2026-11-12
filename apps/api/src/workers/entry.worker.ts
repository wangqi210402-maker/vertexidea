import { Job, Queue, Worker } from 'bullmq'
import { loadConfig } from '../config/env.js'
import { createPg, closePg } from '../infra/pg.js'
import { createRedis, closeRedis } from '../infra/redis.js'
import { ReadCache } from '../infra/read-cache.js'
import { WalletService } from '../modules/billing/wallet-service.js'
import {
  buildChannelAdapters,
  createProviderRegistry,
} from '../modules/providers/registry.js'
import {
  ChannelService,
  ProxyService,
  seedChannels,
} from '../modules/channels/index.js'
import { closeSharedProxyAgents } from '../modules/channels/egress/proxy-fetch.js'
import { SseHub } from '../modules/realtime/sse-hub.js'
import {
  JOB_QUEUE_NAME,
  type JobQueuePayload,
} from '../modules/jobs/job-service.js'
import { eq } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import { whiteBgDeliverySlots } from '@vertexidea/shared'
import {
  INFLIGHT_SCAN_MS,
  FAILED_BOOT_SCAN_LIMIT,
  queuePresence,
  scanInflight,
} from '../modules/jobs/inflight.js'
import { processJob } from './job.processor.js'
import { drainWorker } from './drain.js'
import { requeueMissingJob } from './requeue-missing.js'
import { rollupBatchAfterUnit } from '../modules/jobs/batch-rollup.js'
import {
  loadModelWhitePrepared,
  modelWhiteFanoutPresence,
  modelWhitePoseBullId,
} from '../modules/generation/model-white-fanout.js'
import {
  loadWhiteBgPrepared,
  whiteBgAngleBullId,
  whiteBgFanoutPresence,
} from '../modules/generation/white-bg-fanout.js'
import {
  QUEUE_STALL_LIMIT_REASON,
  isTerminalBullFailure,
  settleQueueFailedJob,
} from './settle-queue-failure.js'
import {
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_HEARTBEAT_KEY,
} from '../modules/system/status.js'
import { encodeWorkerHeartbeat } from '../modules/system/process-sample.js'
import { seedDemoTenant } from '../modules/tenancy/seed.js'
import { createObjectStoreReady } from '../infra/object-store.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const pg = createPg(config.DATABASE_URL)
  const redis = createRedis(config.REDIS_URL)
  const objects = await createObjectStoreReady(config)

  const wallet = new WalletService(pg.db, redis)
  const hot = new ReadCache(redis)

  const proxies = new ProxyService(pg.db)
  const channelHolder: { svc: ChannelService | null } = { svc: null }
  const adapters = buildChannelAdapters(
    (id) => async () => channelHolder.svc?.resolveRuntime(id) ?? null,
    {
      objects,
      resolveModel: async (opts) => {
        const svc = channelHolder.svc
        if (!svc) throw new Error('ChannelService not ready')
        return svc.resolveExecuteModel(opts)
      },
    },
  )
  const channels = new ChannelService(
    pg.db,
    config.SESSION_SECRET,
    adapters,
    proxies,
  )
  channelHolder.svc = channels
  const providers = createProviderRegistry({ objects, channels, adapters })

  const sse = new SseHub(redis, () => createRedis(config.REDIS_URL))
  await sse.start()

  if (config.SEED_ON_BOOT) {
    await seedDemoTenant(pg.db, redis)
    await seedChannels(pg.db)
  }

  const queue = new Queue<JobQueuePayload>(JOB_QUEUE_NAME, {
    connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
  })

  const worker = new Worker<JobQueuePayload>(
    JOB_QUEUE_NAME,
    async (bullJob) => {
      await processJob({
          db: pg.db,
          wallet,
          providers,
          sse,
          redis,
          payload: bullJob.data,
          objects,
          channels,
          hot,
          queue,
        })
    },
    {
      connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
      concurrency: 4,
      maxStalledCount: 1,
    },
  )

  const settleId = async (jobId: string, reason: string) => {
    await settleQueueFailedJob({
      db: pg.db,
      wallet,
      sse,
      redis,
      hot,
      jobId,
      reason,
    })
    try {
      await rollupBatchAfterUnit({
        db: pg.db,
        unitJobId: jobId,
        sse,
        hot,
        redis,
      })
    } catch (err) {
      console.error(`[worker] batch rollup after settle ${jobId}`, err)
    }
  }

  let shuttingDown = false
  const reconcile = async () => {
    if (shuttingDown) return
    await scanInflight({
      redis,
      inspect: async (jobId) => {
        const prepared = await loadWhiteBgPrepared(redis, jobId)
        if (prepared && prepared.angles.length > 0) {
          const slots = whiteBgDeliverySlots(
            prepared.angles,
            prepared.rounds ?? 1,
          )
          const states = await Promise.all(
            slots.map(async (slot) => {
              const child = await Job.fromId(
                queue,
                whiteBgAngleBullId(jobId, slot.angle, slot.round),
              )
              if (!child) return 'absent' as const
              return queuePresence(await child.getState())
            }),
          )
          const childPresence = whiteBgFanoutPresence(states)
          if (childPresence) {
            return { presence: childPresence, ageMs: null }
          }
        }
        const modelPrepared = await loadModelWhitePrepared(redis, jobId)
        if (modelPrepared && modelPrepared.poses.length > 0) {
          const states = await Promise.all(
            modelPrepared.poses.map(async (pose) => {
              const child = await Job.fromId(
                queue,
                modelWhitePoseBullId(jobId, pose),
              )
              if (!child) return 'absent' as const
              return queuePresence(await child.getState())
            }),
          )
          const childPresence = modelWhiteFanoutPresence(states)
          if (childPresence) {
            return { presence: childPresence, ageMs: null }
          }
        }
        const bull = await Job.fromId(queue, jobId)
        if (!bull) {
          const [row] = await pg.db
            .select({ updatedAt: jobs.updatedAt, status: jobs.status })
            .from(jobs)
            .where(eq(jobs.id, jobId))
            .limit(1)
          if (
            !row ||
            row.status === 'failed' ||
            row.status === 'succeeded'
          ) {
            return { presence: 'missing' as const, ageMs: null }
          }
          return {
            presence: 'missing' as const,
            ageMs: Date.now() - row.updatedAt.getTime(),
          }
        }
        return {
          presence: queuePresence(await bull.getState()),
          ageMs: null,
        }
      },
      settle: async (jobId, presence) => {
        if (presence === 'missing') {
          await requeueMissingJob({ db: pg.db, queue, jobId })
          return
        }
        await settleId(
          jobId,
          presence === 'failed' ? '队列任务已失败' : '任务执行中断（worker 已退出），请重新提交',
        )
      },
    })
  }

  const settleAlreadyFailed = async () => {
    const failed = await queue.getJobs(
      ['failed'],
      0,
      FAILED_BOOT_SCAN_LIMIT - 1,
      false,
    )
    for (const bullJob of failed) {
      const jobId = bullJob.data?.jobId || bullJob.id
      if (!jobId) continue
      try {
        await settleId(jobId, bullJob.failedReason || QUEUE_STALL_LIMIT_REASON)
      } catch (err) {
        console.error(`[worker] boot settle ${jobId}`, err)
      }
    }
  }

  worker.on('completed', (job) => {
    console.info(`[worker] completed ${job.id}`)
  })
  worker.on('failed', (job, err) => {
    const reason = err?.message ?? 'Job failed'
    console.error(`[worker] failed ${job?.id}`, reason)
    // Stall-limit and other terminal queue failures skip processJob's catch
    // (the processor is not invoked, or the process already died). Retries
    // have no finishedOn and are left for the next attempt.
    if (!job?.id || !isTerminalBullFailure(job, err)) return
    const jobId = job.data?.jobId || job.id
    void settleId(jobId, reason).catch((settleErr) => {
      console.error(`[worker] settle failed ${jobId}`, settleErr)
    })
  })

  void settleAlreadyFailed()
    .then(() => reconcile())
    .catch((err) => console.error('[worker] boot reconcile', err))
  const reconcileTimer = setInterval(() => {
    void reconcile().catch((err) => console.error('[worker] reconcile', err))
  }, INFLIGHT_SCAN_MS)
  reconcileTimer.unref()

  console.info('[worker] listening on', JOB_QUEUE_NAME)

  const writeHeartbeat = async () => {
    const body = await encodeWorkerHeartbeat()
    await redis.set(WORKER_HEARTBEAT_KEY, body)
  }
  await writeHeartbeat()
  const heartbeat = setInterval(() => {
    void writeHeartbeat().catch((err) => {
      console.error('[worker] heartbeat', err)
    })
  }, WORKER_HEARTBEAT_INTERVAL_MS)

  const shutdown = async () => {
    if (shuttingDown) return
    shuttingDown = true
    clearInterval(reconcileTimer)
    clearInterval(heartbeat)
    await redis.del(WORKER_HEARTBEAT_KEY).catch(() => undefined)
    await drainWorker({
      worker,
      activeCount: () => queue.getActiveCount(),
    })
    await queue.close()
    await sse.stop()
    await closeSharedProxyAgents()
    await closeRedis(redis)
    await closePg(pg)
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
