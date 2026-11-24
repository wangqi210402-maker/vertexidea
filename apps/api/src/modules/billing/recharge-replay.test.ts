import { describe, expect, it } from 'vitest'
import { rechargeAttemptIsOpen, replayedRechargeId } from './recharge-replay.js'

const ORDER_ID = 'rch_0123456789abcdef01234567'

describe('recharge create replay', () => {
  it('reads the order id from a create envelope', () => {
    expect(replayedRechargeId({ data: { id: ORDER_ID } })).toBe(ORDER_ID)
    expect(replayedRechargeId({ data: { id: 'not-an-order' } })).toBeNull()
    expect(replayedRechargeId(null)).toBeNull()
    expect(replayedRechargeId({ ok: true })).toBeNull()
  })

  it('replays only an order the payer can still finish', () => {
    expect(rechargeAttemptIsOpen('pending')).toBe(true)
    expect(rechargeAttemptIsOpen('scanned')).toBe(true)
    expect(rechargeAttemptIsOpen('closed')).toBe(false)
    expect(rechargeAttemptIsOpen('expired')).toBe(false)
    expect(rechargeAttemptIsOpen('failed')).toBe(false)
    expect(rechargeAttemptIsOpen('paid')).toBe(false)
  })
})
