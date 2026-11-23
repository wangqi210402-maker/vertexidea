import { and, count, desc, eq, gt, gte, ilike, lt, or } from 'drizzle-orm'
import { wallets, pointsLedger, users } from '@vertexidea/db'
import {
  adminLedgerDayBounds,
  adminLedgerMatches,
  classifyAdminLedger,
  nextAdminGrantedBalance,
  parseAdminLedgerDay,
  parseAdminLedgerFlow,
  splitCommissionableSpend,
  type AdminLedgerEntry,
  type PointsLedgerEntry,
} from '@vertexidea/shared'
import { creditInviteReward } from '../referral/reward.js'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import {
  commitQuota,
  rollbackQuota,
  syncQuotaBalance,
} from '../../infra/quota.js'
import type { Redis } from 'ioredis'

/** Transaction handle passed to a success claim so it commits with the debit. */
export type WalletTx = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * PG wallets + ledger are durable authority.
 * Redis reserve happens before job insert; commit/rollback on terminal.
 */
export class WalletService {
  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
  ) {}

  async getBalance(orgId: string): Promise<number> {
    const [w] = await this.db
      .select()
      .from(wallets)
      .where(eq(wallets.orgId, orgId))
      .limit(1)
    return w?.pointsBalance ?? 0
  }

  async syncRedis(orgId: string): Promise<void> {
    const bal = await this.getBalance(orgId)
    await syncQuotaBalance(this.redis, orgId, bal)
  }

  /**
   * Commit reserved points into PG ledger (job success).
   * Assumes Redis reserve already held `cost`.
   * Locks the wallet row so two jobs finishing together cannot drop a debit.
   *
   * `claim` runs in the same transaction as the debit. Return false when the
   * job was already settled so this caller does not charge it. A throw rolls
   * the claim back with the debit: a quota or database failure cannot leave
   * the job succeeded and the Redis reserve held.
   *
   * Returns false when `claim` declines. Returns true after the ledger write
   * and the Redis commit.
   */
  async commitJobDebit(
    params: {
      orgId: string
      userId: string
      cost: number
      jobId: string
      reason: string
      category: string
    },
    claim?: (tx: WalletTx) => Promise<boolean>,
  ): Promise<boolean> {
    const cost = Math.max(0, Math.floor(params.cost))
    const charged = await this.db.transaction(async (tx) => {
      if (claim) {
        const owned = await claim(tx)
        if (!owned) return false
      }
      const [w] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.orgId, params.orgId))
        .for('update')
        .limit(1)
      if (!w) throw AppError.internal('钱包缺失')
      if (w.pointsBalance < cost) {
        throw AppError.quota('积分不足', {
          pointsBalance: w.pointsBalance,
          costPoints: cost,
        })
      }
      const balanceAfter = w.pointsBalance - cost
      const split = splitCommissionableSpend(w.adminGrantedBalance ?? 0, cost)
      const ledgerId = newId('led')
      await tx
        .update(wallets)
        .set({
          pointsBalance: balanceAfter,
          adminGrantedBalance: split.adminGrantedAfter,
          version: w.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(wallets.orgId, params.orgId))
      await tx.insert(pointsLedger).values({
        id: ledgerId,
        orgId: params.orgId,
        userId: params.userId,
        delta: -cost,
        balanceAfter,
        category: params.category,
        reason: params.reason,
        jobId: params.jobId,
      })
      await creditInviteReward(tx, {
        spenderUserId: params.userId,
        commissionable: split.commissionable,
        sourceLedgerId: ledgerId,
      })
      return true
    })
    if (!charged) return false
    await commitQuota(this.redis, params.orgId, cost, {
      releaseActiveJob: true,
    })
    return true
  }

  async rollbackJobReserve(params: {
    orgId: string
    cost: number
  }): Promise<void> {
    await rollbackQuota(this.redis, params.orgId, params.cost, {
      releaseActiveJob: true,
    })
    await this.syncRedis(params.orgId)
  }

  /**
   * Admin credit/debit against org wallet (positive or negative integer delta).
   * Enforces non-negative balance via DB check + precheck.
   * Locks the wallet row so overlapping adjustments cannot drop one of them.
   */
  async adminAdjustPoints(params: {
    orgId: string
    userId: string
    delta: number
    reason: string
  }): Promise<number> {
    const delta = Math.trunc(params.delta)
    if (!Number.isInteger(delta) || delta === 0) {
      throw AppError.validation('调整量须为非零整数')
    }
    const reason = params.reason.trim()
    if (!reason) throw AppError.validation('请填写原因')

    const balanceAfter = await this.db.transaction(async (tx) => {
      const [w] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.orgId, params.orgId))
        .for('update')
        .limit(1)
      if (!w) throw AppError.notFound('未找到钱包')
      const next = w.pointsBalance + delta
      if (next < 0) {
        throw AppError.validation('积分不足，无法扣减', {
          pointsBalance: w.pointsBalance,
          delta,
        })
      }
      const adminGrantedBalance = nextAdminGrantedBalance(
        w.adminGrantedBalance ?? 0,
        delta,
      )
      await tx
        .update(wallets)
        .set({
          pointsBalance: next,
          adminGrantedBalance,
          version: w.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(wallets.orgId, params.orgId))
      await tx.insert(pointsLedger).values({
        id: newId('led'),
        orgId: params.orgId,
        userId: params.userId,
        delta,
        balanceAfter: next,
        category: '运营调整',
        reason,
        jobId: null,
      })
      return next
    })
    await this.syncRedis(params.orgId)
    return balanceAfter
  }

  async listLedger(
    orgId: string,
    userId: string,
    options?: {
      page?: number
      pageSize?: number
      kind?: string
      rangeDays?: number
    },
  ): Promise<{
    items: PointsLedgerEntry[]
    page: number
    pageSize: number
    total: number
  }> {
    const page = Math.max(1, Math.floor(options?.page ?? 1) || 1)
    const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20) || 20))
    const filters = [
      eq(pointsLedger.orgId, orgId),
      eq(pointsLedger.userId, userId),
    ]
    if (options?.kind === 'credit') filters.push(gt(pointsLedger.delta, 0))
    else if (options?.kind === 'debit') filters.push(lt(pointsLedger.delta, 0))
    const rangeDays = Math.min(
      366,
      Math.max(0, Math.floor(options?.rangeDays ?? 0) || 0),
    )
    if (rangeDays > 0) {
      filters.push(
        gte(pointsLedger.createdAt, new Date(Date.now() - rangeDays * 86_400_000)),
      )
    }
    const where = and(...filters)
    const [counted] = await this.db
      .select({ total: count() })
      .from(pointsLedger)
      .where(where)
    const total = Number(counted?.total ?? 0)
    const rows = await this.db
      .select()
      .from(pointsLedger)
      .where(where)
      .orderBy(desc(pointsLedger.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize)
    return {
      items: rows.map((r) => ({
        id: r.id,
        delta: r.delta,
        balanceAfter: r.balanceAfter,
        reason: r.reason,
        category: r.category,
        jobId: r.jobId,
        createdAt: r.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    }
  }

  /**
   * Every user's ledger. Time, account text, and exact user id narrow in SQL;
   * flow / project / item use the shared classifier so legacy rows match.
   */
  async listAdminLedger(options?: {
    page?: number
    pageSize?: number
    from?: string
    to?: string
    user?: string
    userId?: string
    flow?: string
    project?: string
    item?: string
  }): Promise<{
    items: AdminLedgerEntry[]
    page: number
    pageSize: number
    total: number
    nextCursor: null
  }> {
    const page = Math.max(1, Math.floor(options?.page ?? 1) || 1)
    const pageSize = Math.min(
      2000,
      Math.max(1, Math.floor(options?.pageSize ?? 50) || 50),
    )
    const flow = parseAdminLedgerFlow(options?.flow)
    const project = options?.project?.trim() ?? ''
    const item = options?.item?.trim() ?? ''
    const needle = options?.user?.trim() ?? ''
    const userId = options?.userId?.trim() ?? ''

    const filters = []
    const bounds = adminLedgerDayBounds(
      parseAdminLedgerDay(options?.from),
      parseAdminLedgerDay(options?.to),
    )
    if (bounds.start) filters.push(gte(pointsLedger.createdAt, bounds.start))
    if (bounds.end) filters.push(lt(pointsLedger.createdAt, bounds.end))
    if (userId) filters.push(eq(pointsLedger.userId, userId))
    if (needle) {
      const pattern = `%${needle}%`
      filters.push(
        or(
          ilike(users.displayName, pattern),
          ilike(users.phoneMasked, pattern),
          ilike(users.email, pattern),
          ilike(users.phoneE164, pattern),
        ),
      )
    }
    const where = filters.length > 0 ? and(...filters) : undefined

    const base = this.db
      .select({
        id: pointsLedger.id,
        delta: pointsLedger.delta,
        balanceAfter: pointsLedger.balanceAfter,
        category: pointsLedger.category,
        reason: pointsLedger.reason,
        createdAt: pointsLedger.createdAt,
        userId: pointsLedger.userId,
        userDisplayName: users.displayName,
        userPhoneMasked: users.phoneMasked,
        userEmail: users.email,
      })
      .from(pointsLedger)
      .innerJoin(users, eq(users.id, pointsLedger.userId))

    const rows = await (where ? base.where(where) : base).orderBy(
      desc(pointsLedger.createdAt),
    )
    const matched = rows.filter((row) =>
      adminLedgerMatches(row, {
        flow,
        project: project || undefined,
        item: item || undefined,
      }),
    )
    const total = matched.length
    const slice = matched.slice((page - 1) * pageSize, page * pageSize)
    return {
      items: slice.map((row) => {
        const view = classifyAdminLedger(row)
        return {
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          flow: view.flow,
          projectName: view.projectName,
          itemName: view.itemName,
          delta: row.delta,
          balanceAfter: row.balanceAfter,
          note: view.note,
          userId: row.userId,
          userDisplayName: row.userDisplayName,
          userPhoneMasked: row.userPhoneMasked,
          userEmail: row.userEmail,
        }
      }),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }
}
