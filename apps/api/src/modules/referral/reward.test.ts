import { describe, expect, it } from 'vitest'
import type { WalletTx } from '../billing/wallet-service.js'
import { creditInviteReward } from './reward.js'

function scriptedTx(steps: unknown[][]) {
  let cursor = 0
  const updates: unknown[] = []
  const inserts: unknown[] = []
  const tx = {
    select() {
      const rows = steps[cursor] ?? []
      cursor += 1
      const query = {
        from: () => query,
        where: () => query,
        for: () => query,
        limit: async () => rows,
      }
      return query
    },
    update() {
      return {
        set(values: unknown) {
          updates.push(values)
          return { where: async () => undefined }
        },
      }
    },
    insert() {
      return {
        values(row: unknown) {
          inserts.push(row)
          return Promise.resolve()
        },
      }
    },
  }
  return { tx: tx as unknown as WalletTx, updates, inserts, get cursor() { return cursor } }
}

describe('creditInviteReward', () => {
  it('credits the direct inviter at the global rate', async () => {
    const script = scriptedTx([
      [{ invitedByUserId: 'agent' }],
      [{ id: 'agent', referralRatePercent: null }],
      [{ orgId: 'org-agent' }],
      [{ ratePercent: 10 }],
      [{ orgId: 'org-agent', invitePointsBalance: 4 }],
    ])
    await creditInviteReward(script.tx, {
      spenderUserId: 'child',
      commissionable: 60,
      sourceLedgerId: 'led_1',
    })
    expect(script.updates).toEqual([
      expect.objectContaining({ invitePointsBalance: 10 }),
    ])
    expect(script.inserts).toEqual([
      expect.objectContaining({
        userId: 'agent',
        spenderUserId: 'child',
        spentPoints: 60,
        giftPoints: 6,
        delta: 6,
        balanceAfter: 10,
        category: '邀请赠送',
        sourceLedgerId: 'led_1',
      }),
    ])
  })

  it('writes nothing when the spender has no inviter', async () => {
    const script = scriptedTx([[{ invitedByUserId: null }]])
    await creditInviteReward(script.tx, {
      spenderUserId: 'child',
      commissionable: 100,
      sourceLedgerId: 'led_2',
    })
    expect(script.inserts).toEqual([])
    expect(script.cursor).toBe(1)
  })

  it('writes nothing when the personal rate floors the gift to zero', async () => {
    const script = scriptedTx([
      [{ invitedByUserId: 'agent' }],
      [{ id: 'agent', referralRatePercent: 0 }],
      [{ orgId: 'org-agent' }],
      [{ ratePercent: 10 }],
    ])
    await creditInviteReward(script.tx, {
      spenderUserId: 'child',
      commissionable: 60,
      sourceLedgerId: 'led_3',
    })
    expect(script.inserts).toEqual([])
  })
})
