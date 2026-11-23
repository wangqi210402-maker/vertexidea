import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm'
import {
  invitePointsLedger,
  memberships,
  referralSettings,
  users,
  wallets,
} from '@vertexidea/db'
import {
  DEFAULT_REFERRAL_RATE_PERCENT,
  effectiveReferralRate,
  parseReferralRatePercent,
  type AdminUserRow,
  type InviteLedgerPage,
  type MyReferral,
  type ReferralInvitee,
  type ReferralSettings,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'
import { REFERRAL_SETTINGS_ID } from './reward.js'

const BOOK_PAGE_SIZE = 10

function searchPattern(raw: string | undefined): string | null {
  const q = raw?.trim().slice(0, 64) ?? ''
  if (!q) return null
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
}

export async function readGlobalReferralRate(db: Db): Promise<number> {
  const [row] = await db
    .select({ ratePercent: referralSettings.ratePercent })
    .from(referralSettings)
    .where(eq(referralSettings.id, REFERRAL_SETTINGS_ID))
    .limit(1)
  return row?.ratePercent ?? DEFAULT_REFERRAL_RATE_PERCENT
}

export async function setGlobalReferralRate(
  db: Db,
  ratePercent: number,
): Promise<ReferralSettings> {
  const parsed = parseReferralRatePercent(ratePercent)
  if (parsed == null) throw AppError.validation('赠送比例须为 0 到 100 的整数')
  const now = new Date()
  await db
    .insert(referralSettings)
    .values({ id: REFERRAL_SETTINGS_ID, ratePercent: parsed, updatedAt: now })
    .onConflictDoUpdate({
      target: referralSettings.id,
      set: { ratePercent: parsed, updatedAt: now },
    })
  return { ratePercent: parsed }
}

export async function setUserReferralRate(
  db: Db,
  userId: string,
  ratePercent: number | null,
): Promise<void> {
  if (ratePercent !== null && parseReferralRatePercent(ratePercent) == null) {
    throw AppError.validation('赠送比例须为 0 到 100 的整数')
  }
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) throw AppError.notFound('用户不存在')
  await db
    .update(users)
    .set({ referralRatePercent: ratePercent, updatedAt: new Date() })
    .where(eq(users.id, userId))
}

export async function resolveActiveInviter(
  db: Db,
  code: string,
): Promise<string> {
  const [row] = await db
    .select({ id: users.id, accountStatus: users.accountStatus })
    .from(users)
    .where(eq(users.inviteCode, code))
    .limit(1)
  if (!row) throw AppError.validation('邀请码不正确')
  if (row.accountStatus !== 'active') throw AppError.validation('邀请码不可用')
  return row.id
}

export async function loadAdminReferralFacts(
  db: Db,
  user: {
    id: string
    inviteCode: string
    invitedByUserId: string | null
    referralRatePercent: number | null
  },
): Promise<
  Pick<
    AdminUserRow,
    | 'inviteCode'
    | 'invitedByDisplayName'
    | 'directInviteeCount'
    | 'referralRatePercent'
    | 'effectiveReferralRatePercent'
    | 'invitePointsBalance'
  >
> {
  const globalRate = await readGlobalReferralRate(db)
  const effective = effectiveReferralRate(user.referralRatePercent, globalRate)
  let invitedByDisplayName: string | null = null
  if (user.invitedByUserId) {
    const [parent] = await db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, user.invitedByUserId))
      .limit(1)
    invitedByDisplayName = parent?.displayName ?? null
  }
  const [counted] = await db
    .select({ total: count() })
    .from(users)
    .where(eq(users.invitedByUserId, user.id))
  const [membership] = await db
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.role, 'owner')))
    .limit(1)
  let invitePointsBalance = 0
  if (membership) {
    const [wallet] = await db
      .select({ invitePointsBalance: wallets.invitePointsBalance })
      .from(wallets)
      .where(eq(wallets.orgId, membership.orgId))
      .limit(1)
    invitePointsBalance = wallet?.invitePointsBalance ?? 0
  }
  return {
    inviteCode: user.inviteCode,
    invitedByDisplayName,
    directInviteeCount: counted?.total ?? 0,
    referralRatePercent: user.referralRatePercent,
    effectiveReferralRatePercent: effective.ratePercent,
    invitePointsBalance,
  }
}

export async function listInviteLedger(
  db: Db,
  userId: string,
  pageInput?: number,
  pageSizeInput?: number,
  q?: string,
): Promise<InviteLedgerPage> {
  const page = Math.max(1, Math.floor(pageInput ?? 1) || 1)
  const pageSize = Math.min(50, Math.max(1, Math.floor(pageSizeInput ?? 20) || 20))
  const pattern = searchPattern(q)
  const where = pattern
    ? and(
        eq(invitePointsLedger.userId, userId),
        ilike(users.displayName, pattern),
      )
    : eq(invitePointsLedger.userId, userId)
  const [counted] = await db
    .select({ total: count() })
    .from(invitePointsLedger)
    .innerJoin(users, eq(users.id, invitePointsLedger.spenderUserId))
    .where(where)
  const rows = await db
    .select({
      id: invitePointsLedger.id,
      createdAt: invitePointsLedger.createdAt,
      spenderUserId: invitePointsLedger.spenderUserId,
      spenderDisplayName: users.displayName,
      spentPoints: invitePointsLedger.spentPoints,
      giftPoints: invitePointsLedger.giftPoints,
      balanceAfter: invitePointsLedger.balanceAfter,
      category: invitePointsLedger.category,
    })
    .from(invitePointsLedger)
    .innerJoin(users, eq(users.id, invitePointsLedger.spenderUserId))
    .where(where)
    .orderBy(desc(invitePointsLedger.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
  return {
    items: rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      spenderUserId: row.spenderUserId ?? '',
      spenderDisplayName: row.spenderDisplayName,
      spentPoints: row.spentPoints,
      giftPoints: row.giftPoints,
      balanceAfter: row.balanceAfter,
      category: row.category,
    })),
    page,
    pageSize,
    total: Number(counted?.total ?? 0),
  }
}

export async function getMyReferral(
  db: Db,
  userId: string,
  options?: {
    ledgerPage?: number
    inviteePage?: number
    q?: string
  },
): Promise<MyReferral> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) throw AppError.notFound('用户不存在')
  const facts = await loadAdminReferralFacts(db, user)
  const effective = effectiveReferralRate(
    user.referralRatePercent,
    await readGlobalReferralRate(db),
  )
  const [sumRow] = await db
    .select({
      total: sql<number>`coalesce(sum(${invitePointsLedger.giftPoints}), 0)::int`,
    })
    .from(invitePointsLedger)
    .where(eq(invitePointsLedger.userId, userId))
  const pattern = searchPattern(options?.q)
  const inviteeWhere = and(
    eq(users.invitedByUserId, userId),
    pattern
      ? or(
          ilike(users.displayName, pattern),
          ilike(users.email, pattern),
          ilike(users.phoneMasked, pattern),
        )
      : undefined,
  )
  const inviteePage = Math.max(1, Math.floor(options?.inviteePage ?? 1) || 1)
  const [countedInvitees] = await db
    .select({ total: count() })
    .from(users)
    .where(inviteeWhere)
  const inviteeRows = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      phoneMasked: users.phoneMasked,
      email: users.email,
      createdAt: users.createdAt,
      spentPoints: sql<number>`coalesce(sum(${invitePointsLedger.spentPoints}), 0)::int`,
      giftPoints: sql<number>`coalesce(sum(${invitePointsLedger.giftPoints}), 0)::int`,
    })
    .from(users)
    .leftJoin(
      invitePointsLedger,
      and(
        eq(invitePointsLedger.spenderUserId, users.id),
        eq(invitePointsLedger.userId, userId),
      ),
    )
    .where(inviteeWhere)
    .groupBy(users.id)
    .orderBy(desc(users.createdAt))
    .limit(BOOK_PAGE_SIZE)
    .offset((inviteePage - 1) * BOOK_PAGE_SIZE)
  const ledger = await listInviteLedger(
    db,
    userId,
    options?.ledgerPage,
    BOOK_PAGE_SIZE,
    options?.q,
  )
  return {
    inviteCode: user.inviteCode,
    ratePercent: effective.ratePercent,
    rateSource: effective.source,
    invitePointsBalance: facts.invitePointsBalance,
    invitePointsTotal: Number(sumRow?.total ?? 0),
    invitedCount: facts.directInviteeCount,
    invitees: {
      items: inviteeRows.map(toInvitee),
      page: inviteePage,
      pageSize: BOOK_PAGE_SIZE,
      total: Number(countedInvitees?.total ?? 0),
    },
    ledger,
  }
}

function toInvitee(row: {
  id: string
  displayName: string
  phoneMasked: string | null
  email: string | null
  createdAt: Date
  spentPoints: number
  giftPoints: number
}): ReferralInvitee {
  return {
    id: row.id,
    displayName: row.displayName,
    phoneMasked: row.phoneMasked,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
    spentPoints: Number(row.spentPoints) || 0,
    giftPoints: Number(row.giftPoints) || 0,
  }
}
