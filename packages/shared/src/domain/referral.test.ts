import { describe, expect, it } from 'vitest'
import {
  effectiveReferralRate,
  formatInviteYuan,
  inviteGiftPoints,
  nextAdminGrantedBalance,
  parseReferralRatePercent,
  readInviteCode,
  splitCommissionableSpend,
} from './referral.js'

describe('readInviteCode', () => {
  it('treats an empty value as no code', () => {
    expect(readInviteCode(undefined)).toEqual({ ok: true, code: null })
    expect(readInviteCode('  ')).toEqual({ ok: true, code: null })
  })

  it('normalizes a real code and rejects anything else', () => {
    expect(readInviteCode(' DEMU234A ')).toEqual({ ok: true, code: 'demu234a' })
    expect(readInviteCode('demo2345').ok).toBe(false)
    expect(readInviteCode('short').ok).toBe(false)
  })
})

describe('invite reward math', () => {
  it('spends admin-granted points before the commissionable remainder', () => {
    expect(splitCommissionableSpend(40, 100)).toEqual({
      giftedUsed: 40,
      commissionable: 60,
      adminGrantedAfter: 0,
    })
    expect(splitCommissionableSpend(100, 100).commissionable).toBe(0)
    expect(inviteGiftPoints(60, 10)).toBe(6)
    expect(inviteGiftPoints(9, 10)).toBe(0)
    expect(inviteGiftPoints(100, 0)).toBe(0)
  })

  it('uses a personal rate when one is set', () => {
    expect(effectiveReferralRate(null, 10)).toEqual({
      ratePercent: 10,
      source: 'global',
    })
    expect(effectiveReferralRate(25, 10)).toEqual({
      ratePercent: 25,
      source: 'user',
    })
  })

  it('keeps admin grants inside the excluded pool', () => {
    expect(nextAdminGrantedBalance(10, 40)).toBe(50)
    expect(nextAdminGrantedBalance(30, -40)).toBe(0)
    expect(parseReferralRatePercent(10)).toBe(10)
    expect(parseReferralRatePercent(10.5)).toBeNull()
    expect(parseReferralRatePercent(101)).toBeNull()
  })

  it('shows 100 invite points as one yuan', () => {
    expect(formatInviteYuan(10)).toBe('¥0.10')
    expect(formatInviteYuan(100)).toBe('¥1.00')
    expect(formatInviteYuan(6)).toBe('¥0.06')
  })
})
