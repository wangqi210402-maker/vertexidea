import { describe, expect, it } from 'vitest'
import type { Redis } from 'ioredis'
import type { LoginResponse } from '@vertexidea/shared'
import { PASSWORD_HAN_MESSAGE } from '@vertexidea/shared'
import { IdempotencyStore } from '../../infra/idempotency.js'
import type { Db } from '../../infra/pg.js'
import { withWriteIdempotency } from '../../http/idempotent-write.js'
import { AuthService } from './auth-service.js'
import { registerAccount, loginWithEmailCode } from './register-account.js'

const session = {
  token: 'tok',
  user: { id: 'user_1' },
} as LoginResponse

function throwingDb(): Db {
  return {
    select: () => {
      throw new Error('db touched')
    },
  } as unknown as Db
}

describe('account passwords', () => {
  const auth = new AuthService(throwingDb(), {} as Redis, 'secret')

  it('rejects Han characters before login, change, or admin reset', async () => {
    await expect(auth.login('a@b.co', '中文密码12')).rejects.toThrow(
      PASSWORD_HAN_MESSAGE,
    )
    await expect(
      auth.changePassword('user_1', 'ok-password', '中文密码12'),
    ).rejects.toThrow(PASSWORD_HAN_MESSAGE)
    await expect(auth.adminResetPassword('user_1', '中文密码12')).rejects.toThrow(
      PASSWORD_HAN_MESSAGE,
    )
  })
})

describe('registerAccount', () => {
  const input = {
    email: 'new@example.com',
    code: '123456',
    password: 'password1',
  }

  it('rejects Han passwords before consuming the code', async () => {
    let consumed = 0
    await expect(
      registerAccount(
        { ...input, password: '中文密码12' },
        {
          emailTaken: async () => false,
          consumeCode: async () => {
            consumed += 1
            return true
          },
          provision: async () => 'user_1',
          issueSession: async () => session,
        },
      ),
    ).rejects.toThrow(PASSWORD_HAN_MESSAGE)
    expect(consumed).toBe(0)
  })

  it('rejects an address that is already registered', async () => {
    let provisions = 0
    await expect(
      registerAccount(input, {
        emailTaken: async () => true,
        consumeCode: async () => true,
        provision: async () => {
          provisions += 1
          return 'user_1'
        },
        issueSession: async () => session,
      }),
    ).rejects.toThrow('该邮箱已注册')
    expect(provisions).toBe(0)
  })

  it('maps a unique violation to the same conflict', async () => {
    await expect(
      registerAccount(input, {
        emailTaken: async () => false,
        consumeCode: async () => true,
        provision: async () => {
          const err = new Error('duplicate') as Error & { code: string }
          err.code = '23505'
          throw err
        },
        issueSession: async () => session,
      }),
    ).rejects.toThrow('该邮箱已注册')
  })

  it('returns the issued session', async () => {
    const result = await registerAccount(input, {
      emailTaken: async () => false,
      consumeCode: async () => true,
      provision: async () => 'user_1',
      issueSession: async () => session,
    })
    expect(result.token).toBe('tok')
    expect(result.user.id).toBe('user_1')
  })

  it('replays the same registration without provisioning again', async () => {
    const redis = {
      store: new Map<string, string>(),
      async get(key: string) {
        return this.store.get(key) ?? null
      },
      async set(key: string, value: string) {
        this.store.set(key, value)
        return 'OK'
      },
    }
    const store = new IdempotencyStore(redis as unknown as Redis, 60)
    let provisions = 0
    const run = () =>
      registerAccount(input, {
        emailTaken: async () => false,
        consumeCode: async () => true,
        provision: async () => {
          provisions += 1
          return 'user_1'
        },
        issueSession: async () => session,
      })
    const first = await withWriteIdempotency(
      store,
      'email:new@example.com',
      'POST /auth/register',
      'key-1',
      'req_1',
      run,
    )
    const second = await withWriteIdempotency(
      store,
      'email:new@example.com',
      'POST /auth/register',
      'key-1',
      'req_1',
      run,
    )
    expect(provisions).toBe(1)
    expect(second).toEqual(first)
  })

  it('rejects a suspended account during code login', async () => {
    await expect(
      loginWithEmailCode(
        { email: 'a@b.co', code: '123456' },
        {
          consumeCode: async () => true,
          findUser: async () => ({ id: 'user_1', accountStatus: 'suspended' }),
          issueSession: async () => session,
        },
      ),
    ).rejects.toThrow('Account suspended')
  })
})
