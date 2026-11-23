import { describe, expect, it, vi } from 'vitest'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { WalletService, type WalletTx } from './wallet-service.js'

const params = {
  orgId: 'org_1',
  userId: 'usr_1',
  cost: 80,
  jobId: 'job_1',
  reason: '白底图',
  category: '图片',
}

/**
 * In-memory transaction: writes stick only when the callback returns.
 * A throw discards them, matching Postgres rollback.
 */
function fakeDb(balance: number) {
  const order: string[] = []
  const state = { balance, debited: false }
  const db = {
    async transaction(fn: (tx: WalletTx) => Promise<boolean>) {
      const local = { balance: state.balance, debited: false }
      let selects = 0
      const tx = {
        select() {
          selects += 1
          const walletRow = selects === 1
          if (walletRow) order.push('select')
          const rows = walletRow
            ? [
                {
                  orgId: params.orgId,
                  pointsBalance: local.balance,
                  version: 3,
                },
              ]
            : []
          const chain = {
            from: () => chain,
            where: () => chain,
            for: () => chain,
            limit: async () => rows,
          }
          return chain
        },
        update() {
          return {
            set(values: { pointsBalance: number }) {
              local.balance = values.pointsBalance
              local.debited = true
              order.push('debit')
              return { where: async () => undefined }
            },
          }
        },
        insert() {
          return {
            values() {
              order.push('ledger')
              return Promise.resolve()
            },
          }
        },
      }
      try {
        const result = await fn(tx as unknown as WalletTx)
        state.balance = local.balance
        state.debited = local.debited
        order.push('commit')
        return result
      } catch (err) {
        order.push('rollback')
        throw err
      }
    },
  }
  return { db: db as unknown as Db, order, state }
}

function fakeRedis() {
  const evalFn = vi.fn(async () => [20, 0])
  const redis = { eval: evalFn, decr: vi.fn(async () => 0) }
  return { redis: redis as unknown as Redis, evalFn }
}

describe('commitJobDebit', () => {
  it('debits only after the success claim accepts, then releases the Redis reserve', async () => {
    const { db, order, state } = fakeDb(100)
    const { redis, evalFn } = fakeRedis()
    const wallet = new WalletService(db, redis)
    let claimed = false

    const charged = await wallet.commitJobDebit(params, async () => {
      order.push('claim')
      claimed = true
      return true
    })

    expect(charged).toBe(true)
    expect(claimed).toBe(true)
    expect(state.debited).toBe(true)
    expect(state.balance).toBe(20)
    expect(order).toEqual(['claim', 'select', 'debit', 'ledger', 'commit'])
    expect(evalFn).toHaveBeenCalledTimes(1)
  })

  it('does not debit or touch Redis when the job was already settled', async () => {
    const { db, order, state } = fakeDb(100)
    const { redis, evalFn } = fakeRedis()
    const wallet = new WalletService(db, redis)

    const charged = await wallet.commitJobDebit(params, async () => {
      order.push('claim')
      return false
    })

    expect(charged).toBe(false)
    expect(state.debited).toBe(false)
    expect(state.balance).toBe(100)
    expect(order).toEqual(['claim', 'commit'])
    expect(evalFn).not.toHaveBeenCalled()
  })

  it('rolls the success claim back and keeps the Redis reserve when the balance cannot cover the job', async () => {
    const { db, order, state } = fakeDb(50)
    const { redis, evalFn } = fakeRedis()
    const wallet = new WalletService(db, redis)

    await expect(
      wallet.commitJobDebit(params, async () => {
        order.push('claim')
        return true
      }),
    ).rejects.toMatchObject({ code: 'VERTEX_QUOTA' })

    expect(state.debited).toBe(false)
    expect(state.balance).toBe(50)
    expect(order).toEqual(['claim', 'select', 'rollback'])
    expect(evalFn).not.toHaveBeenCalled()
  })
})
