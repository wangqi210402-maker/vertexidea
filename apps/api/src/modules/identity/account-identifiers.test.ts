import { describe, expect, it } from 'vitest'
import type { Me } from '@vertexidea/shared'
import {
  assertNewEmailAvailable,
  confirmEmailChange,
} from './email-bind.js'
import { issueRecoveryCode, resolveRecoveryTarget } from './recovery-code.js'
import { registerWithEmail } from './register-account.js'

const phoneOnly = {
  id: 'user_phone',
  accountStatus: 'active',
  phoneE164: '+8613800000001',
  email: null,
}

const both = {
  id: 'user_both',
  accountStatus: 'active',
  phoneE164: '+8613800000001',
  email: 'owner@example.com',
}

function lookups(row: typeof phoneOnly | typeof both | null) {
  return {
    findByPhone: async () => row,
    findByEmail: async () => row,
  }
}

describe('recovery channel', () => {
  it('sends only on the bound channel the user picked', async () => {
    const sms: string[] = []
    const email: string[] = []
    await issueRecoveryCode(
      { account: '13800000001', channel: 'email', ip: '1.1.1.1' },
      {
        ...lookups(both),
        sendSms: async (phone) => {
          sms.push(phone)
        },
        sendEmail: async (address) => {
          email.push(address)
        },
      },
    )
    expect(sms).toEqual([])
    expect(email).toEqual(['owner@example.com'])

    const target = await resolveRecoveryTarget('13800000001', 'email', lookups(both))
    expect(target).toEqual({
      userId: 'user_both',
      accountStatus: 'active',
      subject: 'owner@example.com',
    })
  })

  it('stays silent when the account or the chosen channel is missing', async () => {
    const sent: string[] = []
    const deps = {
      ...lookups(null),
      sendSms: async () => {
        sent.push('sms')
      },
      sendEmail: async () => {
        sent.push('email')
      },
    }
    await issueRecoveryCode(
      { account: '13800000009', channel: 'sms', ip: '1.1.1.1' },
      deps,
    )
    await issueRecoveryCode(
      { account: '13800000001', channel: 'email', ip: '1.1.1.1' },
      { ...deps, ...lookups(phoneOnly) },
    )
    await issueRecoveryCode(
      { account: 'owner@example.com', channel: 'sms', ip: '1.1.1.1' },
      {
        ...deps,
        ...lookups({ ...both, accountStatus: 'suspended' }),
      },
    )
    expect(sent).toEqual([])
    expect(
      await resolveRecoveryTarget('13800000001', 'email', lookups(phoneOnly)),
    ).toBeNull()
  })
})

describe('email registration', () => {
  it('refuses an address that is already registered', async () => {
    let provisioned = 0
    await expect(
      registerWithEmail(
        {
          email: 'Owner@Example.com',
          code: '123456',
          password: 'password1',
        },
        {
          normalize: (value) => value.trim().toLowerCase(),
          emailTaken: async () => true,
          consumeCode: async () => true,
          provision: async () => {
            provisioned += 1
            return 'user_new'
          },
          issueSession: async (userId) => ({
            token: 'tok',
            user: { id: userId } as Me,
          }),
        },
      ),
    ).rejects.toThrow('该邮箱已注册')
    expect(provisioned).toBe(0)
  })

  it('maps a unique violation to the same conflict', async () => {
    await expect(
      registerWithEmail(
        { email: 'new@example.com', code: '123456', password: 'password1' },
        {
          normalize: (value) => value.trim().toLowerCase(),
          emailTaken: async () => false,
          consumeCode: async () => true,
          provision: async () => {
            throw { code: '23505' }
          },
          issueSession: async (userId) => ({
            token: 'tok',
            user: { id: userId } as Me,
          }),
        },
      ),
    ).rejects.toThrow('该邮箱已注册')
  })
})

describe('email bind', () => {
  it('rejects an address that is the current one or already taken', () => {
    expect(() =>
      assertNewEmailAvailable({
        currentEmail: 'owner@example.com',
        nextEmail: 'owner@example.com',
        taken: false,
      }),
    ).toThrow('该邮箱无法使用')
    expect(() =>
      assertNewEmailAvailable({
        currentEmail: null,
        nextEmail: 'taken@example.com',
        taken: true,
      }),
    ).toThrow('该邮箱无法使用')
  })

  it('binds the first email without a current-email ticket', async () => {
    const bound: string[] = []
    const me = await confirmEmailChange(
      {
        userId: 'user_phone',
        email: 'new@example.com',
        code: '123456',
        firstBind: true,
      },
      {
        readTicket: async () => {
          throw new Error('ticket read')
        },
        consumeTicket: async () => {
          throw new Error('ticket consume')
        },
        consumeCode: async () => true,
        setEmail: async (_userId, email) => {
          bound.push(email)
          return { id: 'user_phone', email } as Me
        },
        revokeOtherSessions: async () => undefined,
      },
    )
    expect(bound).toEqual(['new@example.com'])
    expect(me.email).toBe('new@example.com')
  })

  it('requires the current-email ticket before a replacement', async () => {
    await expect(
      confirmEmailChange(
        {
          userId: 'user_both',
          email: 'next@example.com',
          code: '123456',
          firstBind: false,
        },
        {
          readTicket: async () => ({ email: 'other@example.com' }),
          consumeTicket: async () => undefined,
          consumeCode: async () => true,
          setEmail: async () => ({ id: 'user_both' }) as Me,
          revokeOtherSessions: async () => undefined,
        },
      ),
    ).rejects.toThrow('请先验证当前邮箱')
  })
})
