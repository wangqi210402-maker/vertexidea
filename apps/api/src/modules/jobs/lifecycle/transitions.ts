import type { JobLiveRedis } from './live.js'
import {
  forgetJobLive,
  rememberJobLive,
} from './live.js'
import { clearInflight, markInflight } from './inflight.js'

type LiveRedis = Pick<JobLiveRedis, 'eval'>
type InflightRedis = { sadd(key: string, member: string): Promise<unknown> }
type ClearRedis = {
  srem(key: string, member: string): Promise<unknown>
  del?(...keys: string[]): Promise<unknown>
}

/** Enqueue / create: track inflight; do not mark running. */
export async function markQueued(
  redis: InflightRedis,
  jobId: string,
): Promise<void> {
  await markInflight(redis, jobId)
}

/**
 * Processor start: only call when Bull has handed the job as active.
 * Writes live `running` so list overlay matches execution.
 */
export async function markExecuting(
  redis: LiveRedis,
  jobId: string,
  progress = 1,
): Promise<void> {
  await rememberJobLive(redis, jobId, { status: 'running', progress })
}

export async function reportProgress(
  redis: LiveRedis,
  jobId: string,
  progress: number,
): Promise<void> {
  await rememberJobLive(redis, jobId, { status: 'running', progress })
}

/** Stall or return-to-waiting: drop ghost running overlay. */
export async function onStalled(
  redis: Partial<Pick<JobLiveRedis, 'del'>>,
  jobId: string,
): Promise<void> {
  await forgetJobLive(redis, jobId)
}

/** Success path cleanup after durable terminal write. */
export async function clearOpenRuntime(
  redis: ClearRedis & Partial<Pick<JobLiveRedis, 'del'>>,
  jobId: string,
): Promise<void> {
  await clearInflight(redis, jobId)
  await forgetJobLive(redis, jobId)
}
