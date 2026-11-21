import { and, asc, count, desc, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm'
import {
  pointsLedger,
  rechargeOrders,
  wallets,
  type RechargeOrderRow,
} from '@vertexidea/db'
import {
  channelClosedMessage,
  isPayChannel,
  isRechargeOrderId,
  normalizePageQuery,
  PAY_CHANNEL_TITLE,
  PAY_CHANNELS,
  paymentAmountMatches,
  pointsForYuan,
  POINTS_PER_YUAN,
  presentRechargeOrder,
  RECHARGE_MAX_YUAN,
  RECHARGE_MIN_YUAN,
  RECHARGE_TTL_MS,
  rechargePacks,
  type Page,
  type PayChannel,
  type PointsLedgerEntry,
  type RechargeOrder,
  type RechargeOrderListFilter,
  type RechargeOrderStatus,
  type WalletHome,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { newId } from '../../infra/ids.js'
import type { Db } from '../../infra/pg.js'
import { isUniqueViolation } from '../../infra/pg-errors.js'
import { syncQuotaBalance } from '../../infra/quota.js'
import { AppError } from '../../http/errors.js'
import type { PayGateways } from './pay/gateways.js'
import { openOrderAction } from './pay/settle.js'
import { PayGatewayError, type ChannelSnapshot, type PayGateway } from './pay/types.js'

const OPEN_STATUSES = ['pending', 'scanned'] as const
const RECENT_LIMIT = 6
const STATEMENT_LIMIT = 12
const SPAN_MS = 30 * 24 * 60 * 60 * 1000
const SUBJECT = '顶点创想积分充值'

export type SettleResult = 'credited' | 'duplicate' | 'mismatch' | 'missing'

export class RechargeService {
  private readonly codeRetryAt = new Map<string, number>()

  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly loadGateways: () => Promise<PayGateways>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async home(orgId: string, userId: string): Promise<WalletHome> {
    await this.refreshOpen(orgId)
    const pointsBalance = await this.readBalance(orgId)
    try {
      await syncQuotaBalance(this.redis, orgId, pointsBalance)
    } catch (err) {
      console.error('[pay] redis sync', orgId, err instanceof Error ? err.message : err)
    }
    const open = await this.findOpen(orgId)
    const [recentDebits, recentCredits, recent, span] = await Promise.all([
      this.recent(orgId, userId, 'debit'),
      this.recent(orgId, userId, 'credit'),
      this.recentMixed(orgId, userId),
      this.span30(orgId, userId),
    ])
    const gateways = await this.loadGateways()
    return {
      pointsBalance,
      pointsPerYuan: POINTS_PER_YUAN,
      minYuan: RECHARGE_MIN_YUAN,
      maxYuan: RECHARGE_MAX_YUAN,
      ttlMinutes: RECHARGE_TTL_MS / 60_000,
      packs: rechargePacks(),
      channels: PAY_CHANNELS.map((channel) => {
        const available = gateways[channel].available
        return {
          channel,
          title: PAY_CHANNEL_TITLE[channel],
          available,
          unavailableReason: available ? null : channelClosedMessage(channel),
        }
      }),
      openOrder: open ? toPublic(open) : null,
      spent30: span.spent30,
      credited30: span.credited30,
      recent,
      recentDebits,
      recentCredits,
    }
  }

  async create(params: {
    orgId: string
    userId: string
    yuan: number
    channel: PayChannel
  }): Promise<RechargeOrder> {
    const gateway = (await this.loadGateways())[params.channel]
    if (!gateway.available) {
      throw AppError.validation(channelClosedMessage(params.channel))
    }
    await this.refreshOpen(params.orgId)
    const amountFen = params.yuan * 100
    const points = pointsForYuan(params.yuan)
    const open = await this.findOpen(params.orgId)
    if (open && open.channel === params.channel && open.amountFen === amountFen) {
      const fresh = await this.refreshRow(open)
      if (fresh.status === 'pending' || fresh.status === 'scanned') {
        if (staleAlipayQr(fresh.codeUrl)) {
          const created = await gateway.precreate({
            orderId: fresh.id,
            amountFen: fresh.amountFen,
            subject: SUBJECT,
            expiresAt: fresh.expiresAt,
          })
          await this.patch(fresh.id, { codeUrl: created.codeUrl })
          return toPublic(await this.mustGet(fresh.id))
        }
        return toPublic(fresh)
      }
    } else if (open) {
      await this.closeOpen(open)
    }

    const id = newId('rch')
    const expiresAt = new Date(this.now().getTime() + RECHARGE_TTL_MS)
    try {
      await this.db.insert(rechargeOrders).values({
        id,
        orgId: params.orgId,
        userId: params.userId,
        channel: params.channel,
        amountFen,
        points,
        status: 'pending',
        codeUrl: null,
        expiresAt,
      })
    } catch (err) {
      if (!isUniqueViolation(err)) throw err
      const existing = await this.findOpen(params.orgId)
      if (
        existing &&
        existing.channel === params.channel &&
        existing.amountFen === amountFen
      ) {
        return toPublic(await this.refreshRow(existing))
      }
      throw AppError.conflict('已有一笔待支付订单，请先完成或取消')
    }

    try {
      const created = await gateway.precreate({
        orderId: id,
        amountFen,
        subject: SUBJECT,
        expiresAt,
      })
      await this.patch(id, {
        codeUrl: created.codeUrl,
        providerTradeNo: created.providerTradeNo,
      })
    } catch (err) {
      console.error(
        '[pay] precreate',
        params.channel,
        id,
        err instanceof Error ? err.message : err,
      )
      const reason = precreateFailure(err)
      await this.patch(id, {
        status: 'failed',
        codeUrl: null,
        failureReason: reason,
      })
      throw AppError.validation(reason)
    }
    return toPublic(await this.mustGet(id))
  }

  async get(orgId: string, orderId: string): Promise<RechargeOrder> {
    const row = await this.mustGetForOrg(orderId, orgId)
    return toPublic(await this.refreshRow(row))
  }

  async cancel(orgId: string, orderId: string): Promise<RechargeOrder> {
    const row = await this.mustGetForOrg(orderId, orgId)
    const fresh = await this.refreshRow(row)
    if (fresh.status === 'paid') throw AppError.validation('这笔订单已支付')
    if (fresh.status !== 'pending' && fresh.status !== 'scanned') {
      return toPublic(fresh)
    }
    await this.closeOpen(fresh)
    return toPublic(await this.mustGet(fresh.id))
  }

  async list(
    orgId: string,
    options?: { page?: number; pageSize?: number; filter?: RechargeOrderListFilter },
  ): Promise<Page<RechargeOrder>> {
    await this.refreshOpen(orgId)
    const { page, pageSize } = normalizePageQuery(options)
    const filters = [eq(rechargeOrders.orgId, orgId)]
    if (options?.filter === 'open') {
      filters.push(inArray(rechargeOrders.status, [...OPEN_STATUSES]))
    } else if (options?.filter === 'paid') {
      filters.push(eq(rechargeOrders.status, 'paid'))
    }
    const where = and(...filters)
    const [counted] = await this.db
      .select({ total: count() })
      .from(rechargeOrders)
      .where(where)
    const total = Number(counted?.total ?? 0)
    const rows = await this.db
      .select()
      .from(rechargeOrders)
      .where(where)
      .orderBy(desc(rechargeOrders.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize)
    return {
      items: rows.map(toPublic),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }

  async sweep(): Promise<void> {
    const rows = await this.db
      .select()
      .from(rechargeOrders)
      .where(inArray(rechargeOrders.status, [...OPEN_STATUSES]))
      .orderBy(asc(rechargeOrders.expiresAt))
      .limit(40)
    for (const row of rows) {
      try {
        await this.refreshRow(row)
      } catch (err) {
        console.error(
          '[pay] sweep',
          row.id,
          err instanceof Error ? err.message : err,
        )
      }
    }
  }

  /**
   * Credit once after a signature-checked provider proof.
   * A late success still credits if the amount matches, so a closed QR
   * cannot swallow money the provider already captured.
   */
  async applyVerifiedPayment(input: {
    orderId: string
    amountFen: number
    providerTradeNo: string | null
  }): Promise<SettleResult> {
    if (!isRechargeOrderId(input.orderId)) return 'missing'
    const settled = await this.db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(rechargeOrders)
        .where(eq(rechargeOrders.id, input.orderId))
        .for('update')
        .limit(1)
      if (!order) return { kind: 'missing' as const }
      // paidAt survives a status overwrite. A retry must not credit again
      // just because expiry or close replaced `paid` with `expired`.
      if (order.status === 'paid' || order.paidAt) {
        return { kind: 'duplicate' as const }
      }
      if (!paymentAmountMatches(order.amountFen, input.amountFen)) {
        return { kind: 'mismatch' as const }
      }
      const [wallet] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.orgId, order.orgId))
        .for('update')
        .limit(1)
      if (!wallet) throw AppError.internal('钱包缺失')
      const balanceAfter = wallet.pointsBalance + order.points
      const paidAt = new Date()
      await tx
        .update(wallets)
        .set({
          pointsBalance: balanceAfter,
          version: wallet.version + 1,
          updatedAt: paidAt,
        })
        .where(eq(wallets.orgId, order.orgId))
      await tx.insert(pointsLedger).values({
        id: newId('led'),
        orgId: order.orgId,
        userId: order.userId,
        delta: order.points,
        balanceAfter,
        category: '充值',
        reason: order.channel === 'wechat' ? '微信充值' : '支付宝充值',
        jobId: null,
      })
      await tx
        .update(rechargeOrders)
        .set({
          status: 'paid',
          paidAt,
          codeUrl: null,
          providerTradeNo: input.providerTradeNo ?? order.providerTradeNo,
          failureReason: null,
          updatedAt: paidAt,
        })
        .where(eq(rechargeOrders.id, order.id))
      return { kind: 'credited' as const, orgId: order.orgId, balanceAfter }
    })
    if (settled.kind === 'mismatch') {
      console.error('[pay] amount mismatch', input.orderId, input.amountFen)
      return 'mismatch'
    }
    if (settled.kind === 'credited') {
      try {
        await syncQuotaBalance(this.redis, settled.orgId, settled.balanceAfter)
      } catch (err) {
        console.error(
          '[pay] redis sync',
          input.orderId,
          err instanceof Error ? err.message : err,
        )
      }
      return 'credited'
    }
    return settled.kind
  }

  private async refreshOpen(orgId: string): Promise<void> {
    const open = await this.findOpen(orgId)
    if (open) await this.refreshRow(open)
  }

  private async refreshRow(row: RechargeOrderRow): Promise<RechargeOrderRow> {
    if (row.status !== 'pending' && row.status !== 'scanned') return row
    if (!isPayChannel(row.channel)) return row
    const gateway = (await this.loadGateways())[row.channel]
    const now = this.now().getTime()
    let query: 'failed' | 'skipped' | ChannelSnapshot = gateway.available
      ? 'failed'
      : 'skipped'
    if (gateway.available) {
      try {
        query = await gateway.query(row.id)
      } catch (err) {
        console.error(
          '[pay] query',
          row.id,
          err instanceof Error ? err.message : err,
        )
      }
    }
    const action = openOrderAction({
      now,
      expiresAt: row.expiresAt.getTime(),
      gatewayAvailable: gateway.available,
      query,
    })
    if (action.type === 'credit' && query !== 'failed' && query !== 'skipped' && query.state === 'paid') {
      const result = await this.applyVerifiedPayment({
        orderId: row.id,
        amountFen: query.amountFen,
        providerTradeNo: query.providerTradeNo,
      })
      if (result === 'credited' || result === 'duplicate') return this.mustGet(row.id)
      if (result === 'mismatch') {
        await this.patch(row.id, {
          status: 'failed',
          codeUrl: null,
          failureReason: '支付金额与订单不一致',
        })
        return this.mustGet(row.id)
      }
      return row
    }
    if (action.type === 'mark') {
      if (action.status === 'scanned' && row.status === 'scanned') return row
      await this.patch(row.id, {
        status: action.status,
        ...(action.status === 'scanned' ? {} : { codeUrl: null }),
        ...(action.status === 'failed' ? { failureReason: action.reason ?? '支付未完成' } : {}),
      })
      return this.mustGet(row.id)
    }
    if (action.type === 'hold') {
      if (
        staleAlipayQr(row.codeUrl) &&
        gateway.available &&
        now < row.expiresAt.getTime()
      ) {
        return this.attachCode(row, gateway, now)
      }
      const canRequestCode =
        !row.codeUrl &&
        gateway.available &&
        now < row.expiresAt.getTime() &&
        query !== 'failed' &&
        query !== 'skipped' &&
        (query.state === 'pending' || query.state === 'not_found')
      if (canRequestCode) return this.attachCode(row, gateway, now)
      return row
    }
    if (action.type === 'expire' && action.closeProvider) {
      try {
        await gateway.close(row.id)
      } catch (err) {
        console.error(
          '[pay] expire close',
          row.id,
          err instanceof Error ? err.message : err,
        )
      }
    }
    await this.patch(row.id, { status: 'expired', codeUrl: null })
    return this.mustGet(row.id)
  }

  private async attachCode(
    row: RechargeOrderRow,
    gateway: PayGateway,
    now: number,
  ): Promise<RechargeOrderRow> {
    const previous = this.codeRetryAt.get(row.id) ?? 0
    if (now - previous < 15_000) return row
    this.codeRetryAt.set(row.id, now)
    try {
      const created = await gateway.precreate({
        orderId: row.id,
        amountFen: row.amountFen,
        subject: SUBJECT,
        expiresAt: row.expiresAt,
      })
      await this.patch(row.id, {
        codeUrl: created.codeUrl,
        providerTradeNo: created.providerTradeNo,
      })
      return this.mustGet(row.id)
    } catch (err) {
      console.error(
        '[pay] precreate',
        row.channel,
        row.id,
        err instanceof Error ? err.message : err,
      )
      if (!(err instanceof PayGatewayError)) return row
      await this.patch(row.id, {
        status: 'failed',
        codeUrl: null,
        failureReason: precreateFailure(err),
      })
      return this.mustGet(row.id)
    }
  }

  private async closeOpen(row: RechargeOrderRow): Promise<void> {
    if (!isPayChannel(row.channel)) {
      await this.patch(row.id, { status: 'closed', codeUrl: null })
      return
    }
    const gateway = (await this.loadGateways())[row.channel]
    if (gateway.available && row.codeUrl) {
      try {
        await gateway.close(row.id)
      } catch (err) {
        console.error(
          '[pay] close',
          row.id,
          err instanceof Error ? err.message : err,
        )
        throw AppError.validation('暂时无法关闭，请稍后再试')
      }
    }
    const closed = await this.patch(row.id, { status: 'closed', codeUrl: null })
    if (closed) return
    const fresh = await this.mustGet(row.id)
    if (fresh.status === 'paid') throw AppError.validation('这笔订单已支付')
  }

  private async findOpen(orgId: string): Promise<RechargeOrderRow | null> {
    const [row] = await this.db
      .select()
      .from(rechargeOrders)
      .where(
        and(
          eq(rechargeOrders.orgId, orgId),
          inArray(rechargeOrders.status, [...OPEN_STATUSES]),
        ),
      )
      .limit(1)
    return row ?? null
  }

  private async mustGet(id: string): Promise<RechargeOrderRow> {
    const [row] = await this.db
      .select()
      .from(rechargeOrders)
      .where(eq(rechargeOrders.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('未找到这笔充值')
    return row
  }

  private async mustGetForOrg(id: string, orgId: string): Promise<RechargeOrderRow> {
    if (!isRechargeOrderId(id)) throw AppError.notFound('未找到这笔充值')
    const row = await this.mustGet(id)
    if (row.orgId !== orgId) throw AppError.notFound('未找到这笔充值')
    return row
  }

  private async readBalance(orgId: string): Promise<number> {
    const [wallet] = await this.db
      .select()
      .from(wallets)
      .where(eq(wallets.orgId, orgId))
      .limit(1)
    return wallet?.pointsBalance ?? 0
  }

  private async recent(
    orgId: string,
    userId: string,
    sign: 'debit' | 'credit',
  ): Promise<PointsLedgerEntry[]> {
    const rows = await this.db
      .select()
      .from(pointsLedger)
      .where(
        and(
          eq(pointsLedger.orgId, orgId),
          eq(pointsLedger.userId, userId),
          sign === 'debit' ? lt(pointsLedger.delta, 0) : gt(pointsLedger.delta, 0),
        ),
      )
      .orderBy(desc(pointsLedger.createdAt))
      .limit(RECENT_LIMIT)
    return rows.map(toLedgerEntry)
  }

  private async recentMixed(
    orgId: string,
    userId: string,
  ): Promise<PointsLedgerEntry[]> {
    const rows = await this.db
      .select()
      .from(pointsLedger)
      .where(and(eq(pointsLedger.orgId, orgId), eq(pointsLedger.userId, userId)))
      .orderBy(desc(pointsLedger.createdAt))
      .limit(STATEMENT_LIMIT)
    return rows.map(toLedgerEntry)
  }

  private async span30(
    orgId: string,
    userId: string,
  ): Promise<{ spent30: number; credited30: number }> {
    const since = new Date(this.now().getTime() - SPAN_MS)
    const [row] = await this.db
      .select({
        spent: sql<string>`coalesce(sum(case when ${pointsLedger.delta} < 0 then -${pointsLedger.delta} else 0 end), 0)`,
        credited: sql<string>`coalesce(sum(case when ${pointsLedger.delta} > 0 then ${pointsLedger.delta} else 0 end), 0)`,
      })
      .from(pointsLedger)
      .where(
        and(
          eq(pointsLedger.orgId, orgId),
          eq(pointsLedger.userId, userId),
          gte(pointsLedger.createdAt, since),
        ),
      )
    return {
      spent30: Number(row?.spent ?? 0),
      credited30: Number(row?.credited ?? 0),
    }
  }

  /**
   * Close, expire, and failure writes must not land on a row a payment
   * notify already marked paid. Crediting is exactly-once only while that
   * paid status stays put; writing `closed` or `expired` over it lets the
   * provider retry credit the wallet again.
   */
  private async patch(
    id: string,
    set: {
      status?: RechargeOrderStatus
      codeUrl?: string | null
      providerTradeNo?: string | null
      failureReason?: string | null
    },
  ): Promise<boolean> {
    const updated = await this.db
      .update(rechargeOrders)
      .set({ ...set, updatedAt: new Date() })
      .where(
        and(
          eq(rechargeOrders.id, id),
          inArray(rechargeOrders.status, [...OPEN_STATUSES]),
        ),
      )
      .returning({ id: rechargeOrders.id })
    return updated.length > 0
  }
}

function staleAlipayQr(codeUrl: string | null): boolean {
  if (!codeUrl) return false
  try {
    const url = new URL(codeUrl)
    if (url.searchParams.get('method') === 'alipay.trade.page.pay') {
      return url.searchParams.has('qr_pay_mode')
    }
    return url.hostname === 'alipay.com' || url.hostname.endsWith('.alipay.com')
  } catch {
    return false
  }
}

function precreateFailure(err: unknown): string {
  if (err instanceof PayGatewayError) {
    const message = err.message.trim()
    if (message && message.length <= 80 && !/BEGIN |PRIVATE KEY|secret/i.test(message)) {
      return message
    }
  }
  return '没能生成收款码，请重试'
}

function toLedgerEntry(row: {
  id: string
  delta: number
  balanceAfter: number
  reason: string
  category: string
  jobId: string | null
  createdAt: Date
}): PointsLedgerEntry {
  return {
    id: row.id,
    delta: row.delta,
    balanceAfter: row.balanceAfter,
    reason: row.reason,
    category: row.category,
    jobId: row.jobId,
    createdAt: row.createdAt.toISOString(),
  }
}

function toPublic(row: RechargeOrderRow): RechargeOrder {
  const channel: PayChannel = isPayChannel(row.channel) ? row.channel : 'alipay'
  const status: RechargeOrderStatus = isStatus(row.status) ? row.status : 'failed'
  return presentRechargeOrder({
    id: row.id,
    channel,
    amountFen: row.amountFen,
    points: row.points,
    status,
    codeUrl: row.codeUrl,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    failureReason: row.failureReason,
  })
}

function isStatus(value: string): value is RechargeOrderStatus {
  return (
    value === 'pending' ||
    value === 'scanned' ||
    value === 'paid' ||
    value === 'closed' ||
    value === 'expired' ||
    value === 'failed'
  )
}
