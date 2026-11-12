import { describe, expect, it } from 'vitest'
import { loadConfig } from './env.js'

describe('SMS config', () => {
  it('boots without Aliyun credentials because the channel is chosen in admin', () => {
    const config = loadConfig({} as NodeJS.ProcessEnv)
    expect(config.ALIBABA_CLOUD_ACCESS_KEY_ID).toBeUndefined()
    expect(config.ALIBABA_CLOUD_REGION_ID).toBe('cn-hangzhou')
  })
})
