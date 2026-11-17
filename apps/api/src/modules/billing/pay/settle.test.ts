import { describe, expect, it } from 'vitest'
import { PAY_SETTLE_GRACE_MS, openOrderAction } from './settle.js'

const expiresAt = 1_000_000

describe('open recharge settlement', () => {
  it('credits a verified payment even after the QR has expired', () => {
    expect(
      openOrderAction({
        now: expiresAt + 60_000,
        expiresAt,
        gatewayAvailable: true,
        query: { state: 'paid', amountFen: 1000, providerTradeNo: 'trade' },
      }),
    ).toEqual({ type: 'credit' })
  })

  it('holds an unknown result inside the grace window and does not close it', () => {
    expect(
      openOrderAction({
        now: expiresAt + 60_000,
        expiresAt,
        gatewayAvailable: true,
        query: 'failed',
      }),
    ).toEqual({ type: 'hold' })
    expect(
      openOrderAction({
        now: expiresAt + PAY_SETTLE_GRACE_MS + 1,
        expiresAt,
        gatewayAvailable: true,
        query: 'failed',
      }),
    ).toEqual({ type: 'expire', closeProvider: false })
  })

  it('closes only a confirmed unpaid order', () => {
    expect(
      openOrderAction({
        now: expiresAt + 1,
        expiresAt,
        gatewayAvailable: true,
        query: { state: 'pending' },
      }),
    ).toEqual({ type: 'expire', closeProvider: true })
    expect(
      openOrderAction({
        now: expiresAt + 1,
        expiresAt,
        gatewayAvailable: true,
        query: { state: 'scanned' },
      }),
    ).toEqual({ type: 'mark', status: 'scanned' })
  })

  it('expires a channel that is down without calling close', () => {
    expect(
      openOrderAction({
        now: expiresAt + 1,
        expiresAt,
        gatewayAvailable: false,
        query: 'skipped',
      }),
    ).toEqual({ type: 'expire', closeProvider: false })
  })
})
