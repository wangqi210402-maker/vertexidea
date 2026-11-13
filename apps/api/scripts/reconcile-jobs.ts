/**
 * One-shot: run Job Lifecycle reconcileTick against deploy/.env Redis/PG.
 * Usage: pnpm --filter @vertexidea/api exec tsx --env-file=../../deploy/.env ./scripts/reconcile-jobs.ts
 */
import { Queue } from 'bullmq'
import { loadConfig } from '../src/config/env.js'
import { createPg, closePg } from '../src/infra/pg.js'
import { createRedis, closeRedis } from '../src/infra/redis.js'
import { ReadCache } from '../src/infra/read-cache.js'
import { WalletService } from '../src/modules/billing/wallet-service.js'
import {
  JOB_QUEUE_NAME,
  type JobQueuePayload,
} from '../src/modules/jobs/job-service.js'
import { reconcileTick } from '../src/modules/jobs/lifecycle/index.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const pg = createPg(config.DATABASE_URL)
  const redis = createRedis(config.REDIS_URL)
  const wallet = new WalletService(pg.db, redis)
  const hot = new ReadCache(redis)
  const queue = new Queue<JobQueuePayload>(JOB_QUEUE_NAME, {
    connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
  })

  try {
    const result = await reconcileTick({
      db: pg.db,
      redis,
      queue,
      wallet,
      hot,
    })
    console.info('[reconcile-jobs]', result)
  } finally {
    await queue.close()
    await closeRedis(redis)
    await closePg(pg)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
