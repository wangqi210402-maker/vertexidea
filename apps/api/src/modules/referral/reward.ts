import { eq, and } from 'drizzle-orm'
import {
  invitePointsLedger,
  memberships,
  referralSettings,
  users,
  wallets,
} from '@vertexidea/db'
import {
  DEFAULT_REFERRAL_RATE_PERCENT,
  INVITE_GIFT_CATEGORY,
  effectiveReferralRate,
  inviteGiftPoints,
} from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { newId } from '../../infra/ids.js'
import type { WalletTx } from '../billing/wallet-service.js'

export const REFERRAL_SETTINGS_ID = 'default'

/**
 * Credit the direct inviter's withdrawable invite balance.
 * No inviter, a zero rate, or a gift below 1 point writes nothing.
 * The caller already holds the spender wallet lock.
 */
export async function creditInviteReward(
  tx: WalletTx,
  input: {
    spenderUserId: string
    commissionable: number
    sourceLedgerId: string
  },
): Promise<void> {
  if (input.commissionable <= 0) return
  const [spender] = await tx
    .select({
      invitedByUserId: users.invitedByUserId,
    })
    .from(users)
    .where(eq(users.id, input.spenderUserId))
    .limit(1)
  const inviterId = spender?.invitedByUserId
  if (!inviterId) return

  const [inviter] = await tx
    .select({
      id: users.id,
      referralRatePercent: users.referralRatePercent,
    })
    .from(users)
    .where(eq(users.id, inviterId))
    .limit(1)
  if (!inviter) return

  const [membership] = await tx
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(
      and(eq(memberships.userId, inviter.id), eq(memberships.role, 'owner')),
    )
    .limit(1)
  if (!membership) throw AppError.internal('邀请人钱包缺失')

  const [settings] = await tx
    .select({ ratePercent: referralSettings.ratePercent })
    .from(referralSettings)
    .where(eq(referralSettings.id, REFERRAL_SETTINGS_ID))
    .limit(1)
  const rate = effectiveReferralRate(
    inviter.referralRatePercent,
    settings?.ratePercent ?? DEFAULT_REFERRAL_RATE_PERCENT,
  )
  const gift = inviteGiftPoints(input.commissionable, rate.ratePercent)
  if (gift <= 0) return

  const [agentWallet] = await tx
    .select()
    .from(wallets)
    .where(eq(wallets.orgId, membership.orgId))
    .for('update')
    .limit(1)
  if (!agentWallet) throw AppError.internal('邀请人钱包缺失')

  const balanceAfter = agentWallet.invitePointsBalance + gift
  await tx
    .update(wallets)
    .set({
      invitePointsBalance: balanceAfter,
      updatedAt: new Date(),
    })
    .where(eq(wallets.orgId, membership.orgId))
  await tx.insert(invitePointsLedger).values({
    id: newId('inl'),
    orgId: membership.orgId,
    userId: inviter.id,
    delta: gift,
    balanceAfter,
    category: INVITE_GIFT_CATEGORY,
    spenderUserId: input.spenderUserId,
    spentPoints: input.commissionable,
    giftPoints: gift,
    sourceLedgerId: input.sourceLedgerId,
  })
}
