import { describe, expect, it } from 'vitest'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { WalletService } from './wallet-service.js'

/**
 * In-memory stand-in for the wallet row lock.
 * `SELECT … FOR UPDATE` holds the row until the transaction finishes.
 * A plain select lets overlapping debits both read the same balance and
 * the later write drop the earlier charge.
 */
function createWalletDb(initial: { balance: number; version: number }) {
  const wallet = {
    orgId: 'org-1',
    pointsBalance: initial.balance,
    version: initial.version,
  }
  const ledger: Array<{ delta: number; balanceAfter: number; jobId: string | null }> =
    []

  let holder = Promise.resolve()
  function acquire(): Promise<() => void> {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const prev = holder
    holder = holder.then(() => gate)
    return prev.then(() => release)
  }

  let arrived = 0
  let openBarrier: (() => void) | null = null
  const barrier = new Promise<void>((resolve) => {
    openBarrier = resolve
  })

  function select() {
    let lock = false
    const query = {
      from: () => query,
      where: () => query,
      for: (mode: string) => {
        if (mode === 'update') lock = true
        return query
      },
      limit: () => query,
      then: (
        onFulfilled: (rows: Array<typeof wallet>) => unknown,
        onRejected?: (err: unknown) => unknown,
      ) => {
        const run = async () => {
          if (lock) {
            const release = await acquire()
            releases.push(release)
            return [{ ...wallet }]
          }
          arrived += 1
          if (arrived >= 2) openBarrier?.()
          if (parties > 1) await barrier
          return [{ ...wallet }]
        }
        return run().then(onFulfilled, onRejected)
      },
    }
    return query
  }

  const releases: Array<() => void> = []
  let parties = 1

  function plainSelect() {
    const query = {
      from: () => query,
      where: () => query,
      limit: () => query,
      for: () => query,
      then: (
        onFulfilled: (rows: Array<typeof wallet>) => unknown,
        onRejected?: (err: unknown) => unknown,
      ) => Promise.resolve([{ ...wallet }]).then(onFulfilled, onRejected),
    }
    return query
  }

  const db = {
    select: plainSelect,
    transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const mine: Array<() => void> = []
      let held = false
      const tx = {
        select() {
          const query = select()
          const originalThen = query.then.bind(query)
          query.then = (onFulfilled, onRejected) => {
            if (held) {
              return Promise.resolve([{ ...wallet }]).then(onFulfilled, onRejected)
            }
            return originalThen(
              (rows) => {
                held = true
                return onFulfilled(rows)
              },
              onRejected,
            )
          }
          return query
        },
        update: () => ({
          set: (values: { pointsBalance: number; version: number }) => ({
            where: async () => {
              wallet.pointsBalance = values.pointsBalance
              wallet.version = values.version
            },
          }),
        }),
        insert: () => ({
          values: async (row: {
            delta: number
            balanceAfter: number
            jobId: string | null
          }) => {
            ledger.push({
              delta: row.delta,
              balanceAfter: row.balanceAfter,
              jobId: row.jobId,
            })
          },
        }),
      }
      // `select` pushes into the shared list; capture only this tx's releases
      // by snapshotting the length around the callback.
      const before = releases.length
      try {
        return await fn(tx)
      } finally {
        mine.push(...releases.splice(before))
        for (const release of mine) release()
      }
    },
  }

  return {
    db: db as unknown as Db,
    wallet,
    ledger,
    expectOverlap(n: number) {
      parties = n
    },
  }
}

function redisStub(): Redis {
  return {
    eval: async () => [0, 0],
    decr: async () => 0,
    set: async () => 'OK',
    hset: async () => 1,
    hget: async () => '0',
  } as unknown as Redis
}

describe('WalletService concurrent balance', () => {
  it('keeps both job debits when two jobs settle together', async () => {
    const store = createWalletDb({ balance: 100, version: 4 })
    store.expectOverlap(2)
    const wallet = new WalletService(store.db, redisStub())

    await Promise.all([
      wallet.commitJobDebit({
        orgId: 'org-1',
        userId: 'user-1',
        cost: 40,
        jobId: 'job-a',
        reason: '白底',
        category: '生图',
      }),
      wallet.commitJobDebit({
        orgId: 'org-1',
        userId: 'user-1',
        cost: 30,
        jobId: 'job-b',
        reason: '模特',
        category: '生图',
      }),
    ])

    expect(store.wallet.pointsBalance).toBe(30)
    expect(store.wallet.version).toBe(6)
    expect(store.ledger.map((row) => row.delta).sort((a, b) => a - b)).toEqual([
      -40, -30,
    ])
  })

  it('keeps both admin adjustments when they overlap', async () => {
    const store = createWalletDb({ balance: 50, version: 1 })
    store.expectOverlap(2)
    const wallet = new WalletService(store.db, redisStub())

    await Promise.all([
      wallet.adminAdjustPoints({
        orgId: 'org-1',
        userId: 'admin-1',
        delta: 20,
        reason: '补偿',
      }),
      wallet.adminAdjustPoints({
        orgId: 'org-1',
        userId: 'admin-1',
        delta: -10,
        reason: '扣回',
      }),
    ])

    expect(store.wallet.pointsBalance).toBe(60)
    expect(store.wallet.version).toBe(3)
    expect(store.ledger.map((row) => row.delta).sort((a, b) => a - b)).toEqual([
      -10, 20,
    ])
  })
})
