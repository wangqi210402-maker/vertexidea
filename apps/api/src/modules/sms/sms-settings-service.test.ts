import { describe, expect, it } from 'vitest'
import { SmsSettingsService, type SmsModeCache } from './sms-settings-service.js'

class MemoryCache implements SmsModeCache {
  store = new Map<string, string>()
  sets = 0
  dels = 0

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null
  }

  async set(key: string, value: string): Promise<unknown> {
    this.sets += 1
    this.store.set(key, value)
    return 'OK'
  }

  async del(key: string): Promise<unknown> {
    this.dels += 1
    this.store.delete(key)
    return 1
  }
}

describe('SmsSettingsService', () => {
  it('treats a missing row as closed and caches that answer', async () => {
    const cache = new MemoryCache()
    let loads = 0
    const service = new SmsSettingsService(
      async () => {
        loads += 1
        return null
      },
      async () => undefined,
      cache,
    )
    expect(await service.getMode()).toBe('stub')
    expect(await service.getMode()).toBe('stub')
    expect(loads).toBe(1)
    expect(cache.sets).toBe(1)
  })

  it('returns the stored mode and drops the cache when it changes', async () => {
    const cache = new MemoryCache()
    let stored: string | null = 'pnvs'
    const service = new SmsSettingsService(
      async () => stored,
      async (mode) => {
        stored = mode
      },
      cache,
    )
    expect(await service.getMode()).toBe('pnvs')
    expect(await service.setMode('aliyun')).toEqual({ mode: 'aliyun' })
    expect(cache.dels).toBe(1)
    expect(cache.store.size).toBe(0)
    expect(await service.getMode()).toBe('aliyun')
    expect(stored).toBe('aliyun')
  })
})
