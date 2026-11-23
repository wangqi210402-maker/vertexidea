import { POINTS_PER_YUAN } from './wallet.js'

/** Lowercase alphabet without 0/o/1/i/l. */
export const INVITE_CODE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz'
export const INVITE_CODE_LENGTH = 8
export const DEFAULT_REFERRAL_RATE_PERCENT = 10
export const INVITE_GIFT_CATEGORY = '邀请赠送'
export const ADMIN_GRANT_LEDGER_CATEGORY = '运营调整'

const INVITE_CODE_PATTERN = new RegExp(
  `^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`,
)

export type ReferralRateSource = 'user' | 'global'

/** Empty input is no code. A non-empty value that is not a code is rejected. */
export function readInviteCode(
  value: unknown,
): { ok: true; code: string | null } | { ok: false } {
  if (value == null) return { ok: true, code: null }
  if (typeof value !== 'string') return { ok: false }
  const trimmed = value.trim().toLowerCase()
  if (!trimmed) return { ok: true, code: null }
  if (!INVITE_CODE_PATTERN.test(trimmed)) return { ok: false }
  return { ok: true, code: trimmed }
}

/** Integer percent 0–100, or null when the value is not one. */
export function parseReferralRatePercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < 0 || value > 100) return null
  return value
}

export function effectiveReferralRate(
  userRate: number | null | undefined,
  globalRate: number,
): { ratePercent: number; source: ReferralRateSource } {
  if (
    userRate != null &&
    Number.isInteger(userRate) &&
    userRate >= 0 &&
    userRate <= 100
  ) {
    return { ratePercent: userRate, source: 'user' }
  }
  const rate = Number.isInteger(globalRate) ? globalRate : DEFAULT_REFERRAL_RATE_PERCENT
  return { ratePercent: rate, source: 'global' }
}

/**
 * Admin-granted generation points are spent first.
 * Only the remainder earns an invite reward.
 */
export function splitCommissionableSpend(
  adminGranted: number,
  cost: number,
): { giftedUsed: number; commissionable: number; adminGrantedAfter: number } {
  const granted = Math.max(0, Math.floor(adminGranted))
  const spend = Math.max(0, Math.floor(cost))
  const giftedUsed = Math.min(granted, spend)
  return {
    giftedUsed,
    commissionable: spend - giftedUsed,
    adminGrantedAfter: granted - giftedUsed,
  }
}

/** Floor. A result below 1 invite point is zero and writes no row. */
export function inviteGiftPoints(
  commissionable: number,
  ratePercent: number,
): number {
  const spend = Math.floor(commissionable)
  const rate = Math.floor(ratePercent)
  if (spend <= 0 || rate <= 0) return 0
  return Math.floor((spend * rate) / 100)
}

/** After an admin adjustment, the excluded pool moves with the grant or deduct. */
export function nextAdminGrantedBalance(current: number, delta: number): number {
  const granted = Math.max(0, Math.floor(current))
  const change = Math.trunc(delta)
  if (change >= 0) return granted + change
  return Math.max(0, granted + change)
}

/** 100 invite points = 1 yuan. Display only; the book stores points. */
export function formatInviteYuan(points: number): string {
  const negative = points < 0
  const abs = Math.abs(Math.trunc(points))
  const yuan = Math.floor(abs / POINTS_PER_YUAN)
  const fen = abs % POINTS_PER_YUAN
  return `${negative ? '-' : ''}¥${yuan}.${String(fen).padStart(2, '0')}`
}

export type ReferralInvitee = {
  id: string
  displayName: string
  phoneMasked: string | null
  email: string | null
  createdAt: string
  spentPoints: number
  giftPoints: number
}

export type InviteLedgerEntry = {
  id: string
  createdAt: string
  spenderUserId: string
  spenderDisplayName: string
  spentPoints: number
  giftPoints: number
  balanceAfter: number
  category: string
}

export type InviteLedgerPage = {
  items: InviteLedgerEntry[]
  page: number
  pageSize: number
  total: number
}

export type InviteePage = {
  items: ReferralInvitee[]
  page: number
  pageSize: number
  total: number
}

export type MyReferral = {
  inviteCode: string
  ratePercent: number
  rateSource: ReferralRateSource
  invitePointsBalance: number
  invitePointsTotal: number
  invitedCount: number
  invitees: InviteePage
  ledger: InviteLedgerPage
}

export type ReferralSettings = {
  ratePercent: number
}

export type UpdateReferralSettingsRequest = {
  ratePercent: number
}

export type UpdateUserReferralRateRequest = {
  /** Null clears the override and follows the global rate. */
  ratePercent: number | null
}
