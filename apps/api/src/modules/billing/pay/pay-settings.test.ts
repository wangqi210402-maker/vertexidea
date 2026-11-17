import { describe, expect, it } from 'vitest'
import type { Db } from '../../../infra/pg.js'
import { emptyPayMaterial } from './gateways.js'
import { assertPaySettings, PaySettingsService } from './pay-settings-service.js'

const SECRET = 'merchant-private-key-do-not-echo'
const MASTER = 'master-secret-for-tests-32'

function memoryDb() {
  let row: Record<string, unknown> | null = null
  const db = {
    select() {
      return {
        from() {
          return {
            where() {
              return {
                limit: async () => (row ? [{ ...row }] : []),
              }
            },
          }
        },
      }
    },
    insert() {
      return {
        values: async (value: Record<string, unknown>) => {
          row = { ...value }
        },
      }
    },
    update() {
      return {
        set(value: Record<string, unknown>) {
          return {
            where: async () => {
              row = { ...row, ...value }
            },
          }
        },
      }
    },
  }
  return {
    db: db as unknown as Db,
    stored: () => row,
  }
}

const baseInput = {
  notifyBase: '',
  alipayAppId: '2021000000000000',
  alipayGateway: '',
  wechatAppId: '',
  wechatMchId: '',
  wechatMchSerial: '',
  wechatPlatformSerial: '',
  wechatApiBase: '',
}

describe('pay settings', () => {
  it('stores secrets as ciphertext and never returns them', async () => {
    const store = memoryDb()
    const service = new PaySettingsService(store.db, MASTER, emptyPayMaterial())
    const saved = await service.update({
      ...baseInput,
      alipayPrivateKey: SECRET,
      alipayPublicKey: 'alipay-public',
    })
    expect(saved.alipayReady).toBe(true)
    expect(saved.alipayPrivateKeyConfigured).toBe(true)
    expect(JSON.stringify(saved)).not.toContain(SECRET)
    const stored = store.stored()
    expect(stored?.alipayPrivateCiphertext).toEqual(expect.any(String))
    expect(String(stored?.alipayPrivateCiphertext)).not.toContain(SECRET)

    const kept = await service.update(baseInput)
    expect(kept.alipayPrivateKeyConfigured).toBe(true)
    expect(kept.alipayReady).toBe(true)
    expect(JSON.stringify(kept)).not.toContain(SECRET)
  })

  it('keeps WeChat closed until the callback origin is https', async () => {
    const store = memoryDb()
    const service = new PaySettingsService(store.db, MASTER, emptyPayMaterial())
    const saved = await service.update({
      ...baseInput,
      notifyBase: 'https://pay.example.com/',
      wechatAppId: 'wx123',
      wechatMchId: '1900000001',
      wechatMchSerial: 'SERIAL',
      wechatPlatformSerial: 'SERIAL',
      wechatPrivateKey: 'private',
      wechatPlatformCert: 'cert',
      wechatApiV3Key: 'a'.repeat(32),
    })
    expect(saved.notifyBase).toBe('https://pay.example.com')
    expect(saved.wechatReady).toBe(true)
    expect(saved.wechatApiV3KeyConfigured).toBe(true)
    expect(JSON.stringify(saved)).not.toContain('a'.repeat(32))
  })

  it('rejects a callback path and a short APIv3 key', () => {
    expect(() =>
      assertPaySettings({ ...baseInput, notifyBase: 'https://pay.example.com/api' }),
    ).toThrow(/https/)
    expect(() =>
      assertPaySettings({ ...baseInput, wechatApiV3Key: 'short' }),
    ).toThrow(/32/)
  })
})
