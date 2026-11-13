import { Queue } from 'bullmq'
import { desc, inArray } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import { loadConfig } from '../src/config/env.js'
import { createPg, closePg } from '../src/infra/pg.js'
import { createRedis, closeRedis } from '../src/infra/redis.js'
import { JOB_QUEUE_NAME } from '../src/modules/jobs/job-service.js'
import { JOBS_INFLIGHT_KEY } from '../src/modules/jobs/lifecycle/inflight.js'
import { jobLiveKey } from '../src/modules/jobs/lifecycle/live.js'
import { forgetJobLive } from '../src/modules/jobs/lifecycle/live.js'
import { settleQueueFailedJob } from '../src/modules/jobs/lifecycle/settle.js'
import { WalletService } from '../src/modules/billing/wallet-service.js'
import { ReadCache } from '../src/infra/read-cache.js'
import { WORKER_UNAVAILABLE_REASON } from '../src/modules/jobs/lifecycle/types.js'

async function main(): Promise<void> {
  const repair = process.argv.includes('--repair')
  const config = loadConfig()
  const pg = createPg(config.DATABASE_URL)
  const redis = createRedis(config.REDIS_URL)
  const wallet = new WalletService(pg.db, redis)
  const hot = new ReadCache(redis)
  const queue = new Queue(JOB_QUEUE_NAME, {
    connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
  })

  try {
    const open = await pg.db
      .select({
        id: jobs.id,
        status: jobs.status,
        module: jobs.module,
        updatedAt: jobs.updatedAt,
      })
      .from(jobs)
      .where(inArray(jobs.status, ['queued', 'running']))
      .orderBy(desc(jobs.updatedAt))
      .limit(50)
    const inflight = await redis.smembers(JOBS_INFLIGHT_KEY)
    const counts = await queue.getJobCounts(
      'waiting',
      'active',
      'failed',
      'completed',
    )
    console.info(JSON.stringify({ openCount: open.length, inflight, counts }, null, 2))

    for (const row of open) {
      const live = await redis.hgetall(jobLiveKey(row.id))
      const bull = await queue.getJob(row.id)
      const state = bull ? await bull.getState() : null
      const ageMs = Date.now() - row.updatedAt.getTime()
      console.info(
        `${row.id} module=${row.module} pg=${row.status} bull=${state} ageMs=${ageMs} live=${JSON.stringify(live)}`,
      )

      if (!repair) continue
      // Open PG row with no active bull execution → settle / clear ghost live.
      if (state !== 'active') {
        if (live?.status === 'running' || state === 'waiting' || state === 'failed' || !bull) {
          const result = await settleQueueFailedJob({
            db: pg.db,
            wallet,
            redis,
            hot,
            jobId: row.id,
            reason: WORKER_UNAVAILABLE_REASON,
          })
          console.info(`  settled ${row.id} → ${result}`)
        } else {
          await forgetJobLive(redis, row.id)
          console.info(`  demoted live ${row.id}`)
        }
      }
    }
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
