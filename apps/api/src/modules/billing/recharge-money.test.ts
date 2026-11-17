import { describe, expect, it } from 'vitest'
import {
  fenToYuanString,
  isRechargeOrderId,
  parseRechargeYuan,
  paymentAmountMatches,
  pointsForYuan,
  presentRechargeOrder,
  yuanStringToFen,
  type RechargeOrder,
} from '@vertexidea/shared'

function order(overrides: Partial<RechargeOrder> = {}): RechargeOrder {
  return {
    id: `rch_${'a'.repeat(24)}`,
    channel: 'alipay',
    amountFen: 1000,
    points: 1000,
    status: 'pending',
    codeUrl: 'https://qr.example/pay',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    paidAt: null,
    failureReason: null,
    ...overrides,
  }
}

describe('recharge money', () => {
  it('converts fen without float drift', () => {
    expect(fenToYuanString(1000)).toBe('10.00')
    expect(fenToYuanString(1)).toBe('0.01')
    expect(yuanStringToFen('10.00')).toBe(1000)
    expect(yuanStringToFen('10.0')).toBe(1000)
    expect(yuanStringToFen('10')).toBe(1000)
    expect(yuanStringToFen('10.001')).toBeNull()
  })

  it('credits 100 points per yuan', () => {
    expect(pointsForYuan(1)).toBe(100)
    expect(pointsForYuan(10)).toBe(1000)
    expect(pointsForYuan(500)).toBe(50_000)
  })

  it('accepts only integer yuan inside the cashier bounds', () => {
    expect(parseRechargeYuan(10)).toBe(10)
    expect(parseRechargeYuan(10.5)).toBeNull()
    expect(parseRechargeYuan(0)).toBeNull()
    expect(parseRechargeYuan(5001)).toBeNull()
  })

  it('matches a captured amount only when it is the order amount', () => {
    expect(paymentAmountMatches(1000, 1000)).toBe(true)
    expect(paymentAmountMatches(1000, 999)).toBe(false)
    expect(paymentAmountMatches(1000, 1000.5)).toBe(false)
  })

  it('hides the QR once the order can no longer be paid', () => {
    expect(isRechargeOrderId(`rch_${'a'.repeat(24)}`)).toBe(true)
    expect(isRechargeOrderId('rch_short')).toBe(false)
    expect(presentRechargeOrder(order()).codeUrl).toBe('https://qr.example/pay')
    expect(
      presentRechargeOrder(
        order({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
      ).codeUrl,
    ).toBeNull()
    expect(presentRechargeOrder(order({ status: 'paid' })).codeUrl).toBeNull()
  })
})
