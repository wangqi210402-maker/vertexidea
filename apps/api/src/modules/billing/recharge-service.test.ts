import { describe, expect, it } from 'vitest'
import { getTableName } from 'drizzle-orm'
import { rechargeOrders, wallets, type RechargeOrderRow } from '@vertexidea/db'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { RechargeService } from './recharge-service.js'
import type { PayGateway } from './pay/types.js'

const ORDER_ID = 'rch_0123456789abcdef01234567'
const ORG_ID = 'org_1'

/**
 * Pull string fragments out of a Drizzle predicate without walking table cycles.
 * Patch writes include the open statuses; a payment update is only `id = ?`.
 */
function predicateText(node: unknown): string {
  const seen = new Set<unknown>()
  const parts: string[] = []
  const walk = (value: unknown, depth: number) => {
    if (depth > 20 || value == null) return
    if (typeof value === 'string' || typeof value === 'number') {
      parts.push(String(value))
      return
    }
    if (typeof value !== 'object') return
    if (seen.has(value)) return
    seen.add(value)
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1)
      return
    }
    for (const key of Object.keys(value as object)) {
      if (key === 'table') continue
      walk((value as Record<string, unknown>)[key], depth + 1)
    }
  }
  walk(node, 0)
  return parts.join('\n')
}

function guardsOpenRows(condition: unknown): boolean {
  const text = predicateText(condition)
  return text.includes('pending') && text.includes('scanned')
}

function harness(options?: { payOnClose?: boolean }) {
  const order: RechargeOrderRow = {
    id: ORDER_ID,
    orgId: ORG_ID,
    userId: 'usr_1',
    channel: 'alipay',
    amountFen: 1000,
    points: 100,
    status: 'pending',
    codeUrl: 'https://openapi.alipay.com/gateway.do?out_trade_no=' + ORDER_ID,
    providerTradeNo: null,
    failureReason: null,
    expiresAt: new Date(0),
    paidAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }
  const wallet = { pointsBalance: 50, version: 3 }
  let ledgerWrites = 0

  const db = {
    select() {
      return {
        from(table: unknown) {
          const name = getTableName(table as typeof rechargeOrders)
          return {
            where() {
              const limited = {
                async limit() {
                  if (name === getTableName(wallets)) return [{ ...wallet, orgId: ORG_ID }]
                  if (name === getTableName(rechargeOrders)) return [{ ...order }]
                  return []
                },
              }
              return {
                ...limited,
                for() {
                  return limited
                },
              }
            },
          }
        },
      }
    },
    update(table: unknown) {
      const name = getTableName(table as typeof rechargeOrders)
      return {
        set(values: Record<string, unknown>) {
          return {
            where(condition: unknown) {
              const apply = () => {
                if (name === getTableName(wallets)) {
                  wallet.pointsBalance = values.pointsBalance as number
                  wallet.version = values.version as number
                  return []
                }
                if (
                  guardsOpenRows(condition) &&
                  order.status !== 'pending' &&
                  order.status !== 'scanned'
                ) {
                  return []
                }
                if (typeof values.status === 'string') order.status = values.status
                if ('codeUrl' in values) order.codeUrl = (values.codeUrl as string | null) ?? null
                if ('providerTradeNo' in values) {
                  order.providerTradeNo = (values.providerTradeNo as string | null) ?? null
                }
                if ('failureReason' in values) {
                  order.failureReason = (values.failureReason as string | null) ?? null
                }
                if (values.paidAt instanceof Date) order.paidAt = values.paidAt
                if (values.updatedAt instanceof Date) order.updatedAt = values.updatedAt
                return [{ id: order.id }]
              }
              return {
                returning: () => Promise.resolve(apply()),
                then(
                  onFulfilled: (value: unknown) => unknown,
                  onRejected?: (error: unknown) => unknown,
                ) {
                  return Promise.resolve(apply()).then(onFulfilled, onRejected)
                },
              }
            },
          }
        },
      }
    },
    insert() {
      return {
        values() {
          ledgerWrites += 1
          return Promise.resolve()
        },
      }
    },
    async transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      return fn(db)
    },
  }

  const redis = {
    async hset() {
      return 1
    },
    async hget() {
      return '0'
    },
  }

  let service: RechargeService
  const gateway: PayGateway = {
    channel: 'alipay',
    available: true,
    async precreate() {
      throw new Error('unused')
    },
    async query() {
      return { state: 'pending' }
    },
    async close() {
      if (!options?.payOnClose) return
      const result = await service.applyVerifiedPayment({
        orderId: ORDER_ID,
        amountFen: 1000,
        providerTradeNo: 'trade-1',
      })
      expect(result).toBe('credited')
    },
  }
  service = new RechargeService(
    db as unknown as Db,
    redis as unknown as Redis,
    async () => ({
      alipay: gateway,
      wechat: { ...gateway, channel: 'wechat', available: false, async close() {} },
    }),
  )
  return {
    service,
    order,
    wallet,
    ledgerWrites: () => ledgerWrites,
  }
}

describe('recharge settlement vs expiry', () => {
  it('credits once when payment lands while the order is being expired', async () => {
    const { service, order, wallet, ledgerWrites } = harness({ payOnClose: true })

    const viewed = await service.get(ORG_ID, ORDER_ID)

    expect(viewed.status).toBe('paid')
    expect(order.status).toBe('paid')
    expect(wallet.pointsBalance).toBe(150)
    expect(ledgerWrites()).toBe(1)

    const retry = await service.applyVerifiedPayment({
      orderId: ORDER_ID,
      amountFen: 1000,
      providerTradeNo: 'trade-1',
    })
    expect(retry).toBe('duplicate')
    expect(wallet.pointsBalance).toBe(150)
    expect(ledgerWrites()).toBe(1)
  })

  it('expires an unpaid order after the provider close', async () => {
    const { service, order, wallet, ledgerWrites } = harness()

    const viewed = await service.get(ORG_ID, ORDER_ID)

    expect(viewed.status).toBe('expired')
    expect(order.status).toBe('expired')
    expect(wallet.pointsBalance).toBe(50)
    expect(ledgerWrites()).toBe(0)
  })

  it('does not credit a retry after paid was overwritten but paidAt remains', async () => {
    const { service, order, wallet, ledgerWrites } = harness()
    order.status = 'expired'
    order.paidAt = new Date(1)

    const retry = await service.applyVerifiedPayment({
      orderId: ORDER_ID,
      amountFen: 1000,
      providerTradeNo: 'trade-1',
    })

    expect(retry).toBe('duplicate')
    expect(order.status).toBe('expired')
    expect(wallet.pointsBalance).toBe(50)
    expect(ledgerWrites()).toBe(0)
  })
})
