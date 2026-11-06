import { Redis } from 'ioredis'

export type RedisClient = Redis

export function createRedis(redisUrl: string): RedisClient {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
  })
}

export async function pingRedis(redis: RedisClient): Promise<void> {
  const pong = await redis.ping()
  if (pong !== 'PONG') throw new Error(`Unexpected Redis ping: ${pong}`)
}

export async function closeRedis(redis: RedisClient): Promise<void> {
  redis.disconnect()
}
