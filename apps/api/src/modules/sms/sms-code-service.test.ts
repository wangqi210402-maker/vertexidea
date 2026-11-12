import { describe, expect, it } from 'vitest'
import { VertexErrorCode } from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { AppError } from '../../http/errors.js'
import { OtpStore } from './otp-store.js'
import { SmsCodeService } from './sms-code-service.js'
import type { SmsGateway } from './sender.js'
import { StubSmsSender } from './stub-sender.js'

class MemoryRedis {
  private store = new Map<string, { value: string; exp?: number }>()
  now = 1_700_000_000_000

  advance(ms: number) {
    this.now += ms
  }

  private alive(key: string) {
    const row = this.store.get(key)
    if (!row) return null
    if (row.exp != null && this.now >= row.exp) {
      this.store.delete(key)
      return null
    }
    return row
  }

  async get(key: string): Promise<string | null> {
    return this.alive(key)?.value ?? null
  }

  async set(
    key: string,
    value: string,
    mode?: string,
    ttl?: number,
    nx?: string,
  ): Promise<'OK' | null> {
    if (nx === 'NX' && this.alive(key)) return null
    let exp: number | undefined
    if (mode === 'EX' && typeof ttl === 'number') exp = this.now + ttl * 1000
    if (mode === 'PX' && typeof ttl === 'number') exp = this.now + ttl
    this.store.set(key, { value, exp })
    return 'OK'
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0
    for (const key of keys) if (this.store.delete(key)) n += 1
    return n
  }

  async incr(key: string): Promise<number> {
    const row = this.alive(key)
    const next = (row ? Number(row.value) : 0) + 1
    this.store.set(key, { value: String(next), exp: row?.exp })
    return next
  }

  async expire(key: string, sec: number): Promise<number> {
    const row = this.alive(key)
    if (!row) return 0
    row.exp = this.now + sec * 1000
    return 1
  }

  async ttl(key: string): Promise<number> {
    const row = this.store.get(key)
    if (!row) return -2
    if (row.exp == null) return -1
    if (this.now >= row.exp) {
      this.store.delete(key)
      return -2
    }
    return Math.ceil((row.exp - this.now) / 1000)
  }
}

const PHONE = '+8613800000001'

function harness() {
  const redis = new MemoryRedis()
  const sender = new StubSmsSender()
  const service = new SmsCodeService(
    new OtpStore(redis as unknown as Redis, 'session-secret'),
    async () => 'stub',
    { stub: sender, aliyun: sender, pnvs: sender },
  )
  return { redis, sender, service }
}

describe('SmsCodeService', () => {
  it('sends a code and isolates purpose', async () => {
    const { sender, service } = harness()
    await service.issue({
      phoneE164: PHONE,
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: false,
    })
    const code = sender.sent[0]?.code ?? ''
    expect(sender.sent[0]?.phoneNational).toBe('13800000001')
    expect(sender.sent[0]?.purpose).toBe('register')
    expect(await service.consume(PHONE, 'reset_password', code)).toBe(false)
    expect(await service.consume(PHONE, 'register', code)).toBe(true)
    expect(await service.consume(PHONE, 'register', code)).toBe(false)
  })

  it('does not send when the number is not eligible', async () => {
    const { sender, service } = harness()
    await service.issue({
      phoneE164: PHONE,
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: true,
    })
    await service.issue({
      phoneE164: '+8613800000002',
      purpose: 'reset_password',
      ip: '1.1.1.2',
      accountExists: false,
    })
    await service.issue({
      phoneE164: '+8613800000003',
      purpose: 'reset_password',
      ip: '1.1.1.3',
      accountExists: true,
      suspended: true,
    })
    expect(sender.sent).toEqual([])
  })

  it('burns the code after five wrong attempts', async () => {
    const { sender, service } = harness()
    await service.issue({
      phoneE164: PHONE,
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: false,
    })
    const code = sender.sent[0]?.code ?? ''
    for (let i = 0; i < 5; i++) {
      expect(await service.consume(PHONE, 'register', '000000')).toBe(false)
    }
    expect(await service.consume(PHONE, 'register', code)).toBe(false)
  })

  it('rate-limits a second send inside the cooldown', async () => {
    const { service } = harness()
    await service.issue({
      phoneE164: PHONE,
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: false,
    })
    await expect(
      service.issue({
        phoneE164: PHONE,
        purpose: 'register',
        ip: '1.1.1.1',
        accountExists: false,
      }),
    ).rejects.toMatchObject({ code: VertexErrorCode.RATE_LIMIT })
  })

  it('drops the stored code when the sender fails', async () => {
    const redis = new MemoryRedis()
    const sender: StubSmsSender = {
      sent: [],
      async sendVerification() {
        throw new Error('down')
      },
    }
    const service = new SmsCodeService(
      new OtpStore(redis as unknown as Redis, 'session-secret'),
      async () => 'stub',
      { stub: sender, aliyun: sender, pnvs: sender },
    )
    await expect(
      service.issue({
        phoneE164: PHONE,
        purpose: 'register',
        ip: '1.1.1.1',
        accountExists: false,
      }),
    ).rejects.toBeInstanceOf(AppError)
    expect(await service.consume(PHONE, 'register', '123456')).toBe(false)
  })

  it('asks SMS authentication to check the code and does not store one', async () => {
    const redis = new MemoryRedis()
    const sent: Array<string | undefined> = []
    const checked: string[] = []
    const pnvs: SmsGateway = {
      async sendVerification(input) {
        sent.push(input.code)
        return { bizId: 'pnvs-1' }
      },
      async checkVerification(input) {
        checked.push(input.code)
        return input.code === '665402' && input.purpose === 'register'
      },
    }
    const idle = new StubSmsSender()
    const service = new SmsCodeService(
      new OtpStore(redis as unknown as Redis, 'session-secret'),
      async () => 'pnvs',
      { stub: idle, aliyun: idle, pnvs },
    )
    await service.issue({
      phoneE164: PHONE,
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: false,
    })
    expect(sent).toEqual([undefined])
    expect(await service.consume(PHONE, 'register', '000000')).toBe(false)
    expect(await service.consume(PHONE, 'register', '665402')).toBe(true)
    expect(checked).toEqual(['000000', '665402'])
    expect(idle.sent).toEqual([])
  })
})
