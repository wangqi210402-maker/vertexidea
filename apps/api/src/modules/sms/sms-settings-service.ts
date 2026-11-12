import type { SmsDeliverMode } from '@vertexidea/shared'
import { isSmsDeliverMode } from '@vertexidea/shared'

const CACHE_KEY = 'sms:mode'
const CACHE_TTL_SEC = 300

export type SmsModeCache = {
  get(key: string): Promise<string | null>
  set(key: string, value: string, expiry: 'EX', ttlSec: number): Promise<unknown>
  del(key: string): Promise<unknown>
}

/**
 * The delivery mode lives in Postgres. A repeated read of the same row hits Redis.
 * Saving deletes the cache so the next send uses the new mode without a restart.
 */
export class SmsSettingsService {
  constructor(
    private readonly load: () => Promise<string | null>,
    private readonly save: (mode: SmsDeliverMode) => Promise<void>,
    private readonly redis: SmsModeCache,
  ) {}

  async getMode(): Promise<SmsDeliverMode> {
    const cached = await this.readCache()
    if (cached) return cached
    const mode = storedMode(await this.load())
    await this.writeCache(mode)
    return mode
  }

  async setMode(mode: SmsDeliverMode): Promise<{ mode: SmsDeliverMode }> {
    await this.save(mode)
    try {
      await this.redis.del(CACHE_KEY)
    } catch {
      // The next read falls through to Postgres when the cache is stale.
    }
    return { mode }
  }

  private async readCache(): Promise<SmsDeliverMode | null> {
    try {
      return storedModeOrNull(await this.redis.get(CACHE_KEY))
    } catch {
      return null
    }
  }

  private async writeCache(mode: SmsDeliverMode): Promise<void> {
    try {
      await this.redis.set(CACHE_KEY, mode, 'EX', CACHE_TTL_SEC)
    } catch {
      // A cache miss still serves the Postgres row.
    }
  }
}

function storedMode(value: string | null): SmsDeliverMode {
  return storedModeOrNull(value) ?? 'stub'
}

function storedModeOrNull(value: string | null | undefined): SmsDeliverMode | null {
  if (!value || !isSmsDeliverMode(value)) return null
  return value
}
