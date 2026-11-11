import { describe, expect, it } from 'vitest'
import { loadConfig } from './env.js'

describe('SMS config', () => {
  it('fails closed when aliyun delivery is missing sign, template, or keys', () => {
    expect(() =>
      loadConfig({ SMS_DELIVER: 'aliyun' } as NodeJS.ProcessEnv),
    ).toThrow(/SMS_DELIVER=aliyun/)
  })

  it('accepts stub delivery without Aliyun credentials', () => {
    const config = loadConfig({ SMS_DELIVER: 'stub' } as NodeJS.ProcessEnv)
    expect(config.SMS_DELIVER).toBe('stub')
  })
})