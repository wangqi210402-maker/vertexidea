import { Worker } from 'bullmq'
import { loadConfig } from '../config/env.js'
import { createPg, closePg } from '../infra/pg.js'
import { createRedis, closeRedis } from '../infra/redis.js'
import { WalletService } from '../modules/billing/wallet-service.js'
import { createStubRegistry } from '../modules/providers/stub.js'
import { SseHub } from '../modules/realtime/sse-hub.js'
import {
  JOB_QUEUE_NAME,
  type JobQueuePayload,
} from '../modules/jobs/job-service.js'
import { processJob } from './job.processor.js'
import { seedDemoTenant } from '../modules/tenancy/seed.js'
import { createObjectStoreReady } from '../infra/object-store.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const pg = createPg(config.DATABASE_URL)
  const redis = createRedis(config.REDIS_URL)
  const objects = await createObjectStoreReady(config)

  const wallet = new WalletService(pg.db, redis)
  const providers = createStubRegistry(objects)
  const sse = new SseHub(redis, () => createRedis(config.REDIS_URL))
  await sse.start()

  if (config.SEED_ON_BOOT) {
    await seedDemoTenant(pg.db, redis)
  }

  const worker = new Worker<JobQueuePayload>(
    JOB_QUEUE_NAME,
    async (bullJob) => {
      await processJob({
        db: pg.db,
        wallet,
        providers,
        sse,
        payload: bullJob.data,
      })
    },
    {
      connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
      concurrency: 4,
    },
  )

  worker.on('completed', (job) => {
    console.info(`[worker] completed ${job.id}`)
  })
  worker.on('failed', (job, err) => {
    console.error(`[worker] failed ${job?.id}`, err)
  })

  console.info('[worker] listening on', JOB_QUEUE_NAME)

  const shutdown = async () => {
    await worker.close()
    await sse.stop()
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
