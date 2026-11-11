import { describe, expect, it } from 'vitest'
import type { Redis } from 'ioredis'
import type { LoginResponse, Me } from '@vertexidea/shared'
import { PASSWORD_HAN_MESSAGE } from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { AuthService, hashPassword } from './auth-service.js'
import {
  confirmPhoneChange,
  markPhoneChangeVerified,
  readPhoneChangeTicket,
  rememberNewPhone,
} from './phone-bind.js'
import { resetPassword } from './reset-password.js'

class MemoryRedis {
  private store = new Map<string, { value: string; exp?: number }>()
  now = 1_700_000_000_000
  deleted: string[] = []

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
    this.store.set(key, { value, exp })
    return 'OK'
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0
    for (const key of keys) {
      this.deleted.push(key)
      if (this.store.delete(key)) n += 1
    }
    return n
  }
}

function throwingDb(): Db {
  return {
    select: () => {
      throw new Error('db touched')
    },
  } as unknown as Db
}

describe('phone login', () => {
  const auth = new AuthService(throwingDb(), {} as Redis, 'secret')

  it('rejects Han characters before looking up the phone', async () => {
    await expect(auth.login('13800000001', '中文密码12')).rejects.toThrow(
      PASSWORD_HAN_MESSAGE,
    )
  })

  it('rejects a value that is neither a phone nor an email before lookup', async () => {
    await expect(auth.login('not-an-account', 'password1')).rejects.toThrow(
      '手机号或密码错误',
    )
  })
})

function userLookupDb(user: Record<string, unknown> | null): Db {
  const chain = {
    from() {
      return chain
    },
    where() {
      return chain
    },
    limit: async () => (user ? [user] : []),
  }
  return { select: () => chain } as unknown as Db
}

class RecordingAuth extends AuthService {
  issued: string[] = []

  override async issueSession(userId: string): Promise<LoginResponse> {
    this.issued.push(userId)
    return { token: 'tok', user: { id: userId } as Me }
  }
}

describe('email in the login box', () => {
  it('signs in any account that has bound that email', async () => {
    const passwordHash = await hashPassword('123456')
    const admin = new RecordingAuth(
      userLookupDb({
        id: 'user_demo',
        email: '123@123.com',
        passwordHash,
        roleGlobal: 'admin',
        accountStatus: 'active',
      }),
      {} as Redis,
      'secret',
    )
    await admin.login(' 123@123.COM ', '123456')
    expect(admin.issued).toEqual(['user_demo'])

    const staff = new RecordingAuth(
      userLookupDb({
        id: 'user_admin',
        email: 'admin@vertexidea.local',
        passwordHash,
        roleGlobal: 'user',
        accountStatus: 'active',
      }),
      {} as Redis,
      'secret',
    )
    await staff.login('admin@vertexidea.local', '123456')
    expect(staff.issued).toEqual(['user_admin'])
  })
})

describe('resetPassword', () => {
  const body = {
    account: '13800000001',
    channel: 'sms' as const,
    code: '123456',
    newPassword: 'password1',
  }

  it('revokes every session after a successful reset', async () => {
    const revoked: string[] = []
    const consumed: string[] = []
    await resetPassword(body, {
      resolve: async () => ({
        userId: 'user_1',
        accountStatus: 'active',
        subject: '+8613800000001',
      }),
      consumeCode: async (subject) => {
        consumed.push(subject)
        return true
      },
      setPassword: async () => undefined,
      revokeSessions: async (userId) => {
        revoked.push(userId)
      },
    })
    expect(consumed).toEqual(['+8613800000001'])
    expect(revoked).toEqual(['user_1'])
  })

  it('hides a missing or suspended account behind the same error', async () => {
    const consumed: string[] = []
    await expect(
      resetPassword(body, {
        resolve: async () => null,
        consumeCode: async () => {
          consumed.push('called')
          return true
        },
        setPassword: async () => undefined,
        revokeSessions: async () => undefined,
      }),
    ).rejects.toThrow('验证码错误或已过期')
    await expect(
      resetPassword(body, {
        resolve: async () => ({
          userId: 'user_1',
          accountStatus: 'suspended',
          subject: '+8613800000001',
        }),
        consumeCode: async () => {
          consumed.push('called')
          return true
        },
        setPassword: async () => undefined,
        revokeSessions: async () => undefined,
      }),
    ).rejects.toThrow('验证码错误或已过期')
    expect(consumed).toEqual([])
  })
})

describe('phone change ticket', () => {
  it('expires and refuses a number that was not the one we texted', async () => {
    const redis = new MemoryRedis()
    await markPhoneChangeVerified(redis as unknown as Redis, 'user_1')
    await rememberNewPhone(redis as unknown as Redis, 'user_1', '+8613800000002')
    redis.advance(11 * 60 * 1000)
    expect(await readPhoneChangeTicket(redis as unknown as Redis, 'user_1')).toBeNull()

    const fresh = new MemoryRedis()
    await rememberNewPhone(fresh as unknown as Redis, 'user_1', '+8613800000002')
    await expect(
      confirmPhoneChange(
        { userId: 'user_1', phone: '13800000003', code: '123456' },
        {
          readTicket: (userId) => readPhoneChangeTicket(fresh as unknown as Redis, userId),
          consumeTicket: async () => undefined,
          consumeCode: async () => true,
          setPhone: async () => ({ id: 'user_1' }) as Me,
          revokeOtherSessions: async () => undefined,
        },
      ),
    ).rejects.toThrow('请先验证当前手机号')
  })
})

describe('revokeUserSessions', () => {
  it('keeps the current session and deletes the others', async () => {
    const revoked: string[] = []
    const redis = new MemoryRedis()
    const db = {
      select: () => ({
        from: () => ({
          where: async () => [
            { id: 's1', tokenHash: 'keep' },
            { id: 's2', tokenHash: 'drop' },
          ],
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            revoked.push('row')
          },
        }),
      }),
    }
    const auth = new AuthService(db as unknown as Db, redis as unknown as Redis, 'secret')
    await auth.revokeUserSessions('user_1', 'keep')
    expect(revoked).toEqual(['row'])
    expect(redis.deleted).toEqual(['sess:drop'])
  })
})
