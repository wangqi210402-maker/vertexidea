import { describe, expect, it } from 'vitest'
import type { Redis } from 'ioredis'
import { VertexErrorCode } from '@vertexidea/shared'
import { EmailCodeService } from './email-code-service.js'
import { AppError } from '../../http/errors.js'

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

function harness() {
  const redis = new MemoryRedis()
  const sent: Array<{ to: string; code: string; purpose: string }> = []
  const service = new EmailCodeService(
    redis as unknown as Redis,
    'session-secret',
    async (to, code, purpose) => {
      sent.push({ to, code, purpose })
    },
  )
  return { redis, sent, service }
}

describe('EmailCodeService', () => {
  it('normalizes the address and isolates purpose', async () => {
    const { sent, service } = harness()
    await service.issue({
      email: ' User@Example.com ',
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: false,
    })
    const code = sent[0]?.code ?? ''
    expect(sent[0]?.to).toBe('user@example.com')
    expect(await service.consume('user@example.com', 'reset_password', code)).toBe(false)
    expect(await service.consume('user@example.com', 'register', code)).toBe(true)
  })

  it('does not send when the address is not eligible', async () => {
    const { sent, service } = harness()
    await service.issue({
      email: 'taken@example.com',
      purpose: 'register',
      ip: '1.1.1.1',
      accountExists: true,
    })
    await service.issue({
      email: 'missing@example.com',
      purpose: 'reset_password',
      ip: '1.1.1.2',
      accountExists: false,
    })
    await service.issue({
      email: 'paused@example.com',
      purpose: 'reset_password',
      ip: '1.1.1.3',
      accountExists: true,
      suspended: true,
    })
    expect(sent).toEqual([])
  })

  it('burns the code after five wrong attempts', async () => {
    const { sent, service, redis } = harness()
    await service.issue({
      email: 'a@b.co',
      purpose: 'reset_password',
      ip: '1.1.1.1',
      accountExists: true,
    })
    const code = sent[0]?.code ?? ''
    for (let i = 0; i < 5; i += 1) {
      expect(await service.consume('a@b.co', 'reset_password', '000000')).toBe(false)
    }
    redis.advance(61_000)
    expect(await service.consume('a@b.co', 'reset_password', code)).toBe(false)
  })

  it('expires the code', async () => {
    const { sent, service, redis } = harness()
    await service.issue({
      email: 'a@b.co',
      purpose: 'reset_password',
      ip: '1.1.1.1',
      accountExists: true,
    })
    const code = sent[0]?.code ?? ''
    redis.advance(10 * 60 * 1000 + 1)
    expect(await service.consume('a@b.co', 'reset_password', code)).toBe(false)
  })

  it('rate limits a second send inside the cooldown', async () => {
    const { service } = harness()
    await service.issue({
      email: 'a@b.co',
      purpose: 'reset_password',
      ip: '1.1.1.1',
      accountExists: true,
    })
    await expect(
      service.issue({
        email: 'a@b.co',
        purpose: 'reset_password',
        ip: '1.1.1.1',
        accountExists: true,
      }),
    ).rejects.toMatchObject({ code: VertexErrorCode.RATE_LIMIT })
  })

  it('rate limits the sixth send in an hour', async () => {
    const { service, redis } = harness()
    for (let i = 0; i < 5; i += 1) {
      await service.issue({
        email: 'a@b.co',
        purpose: 'reset_password',
        ip: '1.1.1.1',
        accountExists: true,
      })
      redis.advance(61_000)
    }
    await expect(
      service.issue({
        email: 'a@b.co',
        purpose: 'reset_password',
        ip: '1.1.1.1',
        accountExists: true,
      }),
    ).rejects.toBeInstanceOf(AppError)
  })
})
