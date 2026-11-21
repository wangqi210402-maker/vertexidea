import { Queue, Worker } from 'bullmq'
import { loadConfig } from '../config/env.js'
import { createPg, closePg } from '../infra/pg.js'
import { configureMediaIngest } from '../infra/media-ingest.js'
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
import { rollupBatchAfterUnit } from '../modules/jobs/batch-rollup.js'
import {
  FAILED_BOOT_SCAN_LIMIT,
  INFLIGHT_SCAN_MS,
  QUEUE_STALL_LIMIT_REASON,
  isTerminalBullFailure,
  onStalled,
  reconcileTick,
  settleQueueFailedJob,
} from '../modules/jobs/lifecycle/index.js'
import {
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_HEARTBEAT_KEY,
} from '../modules/system/status.js'
import { encodeWorkerHeartbeat } from '../modules/system/process-sample.js'
import { seedDemoTenant } from '../modules/tenancy/seed.js'
import { createObjectStoreReady } from '../infra/object-store.js'
import { LibraryService } from '../modules/library/library-service.js'
import { processJob } from './job.processor.js'
import { drainWorker } from './drain.js'
import {
  bindFailureLocalizer,
  createTranslationMemory,
  localizeFailureMessage,
} from '../modules/jobs/error-localize.js'
import { createDeepseekErrorTranslator } from '../modules/jobs/error-translate-deepseek.js'

async function main(): Promise<void> {
  const config = loadConfig()
  configureMediaIngest(config.MEDIA_INGEST_CONCURRENCY)
  const pg = createPg(config.DATABASE_URL, {
    max: config.WORKER_CONCURRENCY + 4,
    applicationName: 'vertexidea-worker',
  })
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
  bindFailureLocalizer((message) =>
    localizeFailureMessage(message, {
      memory: createTranslationMemory(pg.db, redis),
      translate: createDeepseekErrorTranslator(channels),
    }),
  )
  const providers = createProviderRegistry({ objects, channels, adapters })
  const library = new LibraryService(
    pg.db,
    objects,
    config.SIGNED_URL_TTL_SEC,
    hot,
  )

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
        library,
        hot,
        queue,
      })
    },
    {
      connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
      concurrency: config.WORKER_CONCURRENCY,
      maxStalledCount: 1,
    },
  )

  const afterSettle = async (jobId: string) => {
    await rollupBatchAfterUnit({
      db: pg.db,
      unitJobId: jobId,
      sse,
      hot,
      redis,
    })
  }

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
      await afterSettle(jobId)
    } catch (err) {
      console.error(`[worker] batch rollup after settle ${jobId}`, err)
    }
  }

  let shuttingDown = false
  const reconcile = async () => {
    if (shuttingDown) return
    await reconcileTick({
      db: pg.db,
      redis,
      queue,
      wallet,
      sse,
      hot,
      afterSettle,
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
    const reason = err?.message ?? '任务失败'
    console.error(`[worker] failed ${job?.id}`, reason)
    if (!job?.id || !isTerminalBullFailure(job, err)) return
    const jobId = job.data?.jobId || job.id
    void settleId(jobId, reason).catch((settleErr) => {
      console.error(`[worker] settle failed ${jobId}`, settleErr)
    })
  })
  worker.on('stalled', (jobId) => {
    console.warn(`[worker] stalled ${jobId}`)
    void onStalled(redis, jobId).catch((err) => {
      console.error(`[worker] stalled demote ${jobId}`, err)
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
    const body = await encodeWorkerHeartbeat({
      concurrencyLimit: config.WORKER_CONCURRENCY,
    })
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
    bindFailureLocalizer(null)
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
