import type { PointsLedgerEntry } from './me.js'

/** Scan-to-pay channels. Server decides which are actually open. */
export const PAY_CHANNELS = ['alipay', 'wechat'] as const
export type PayChannel = (typeof PAY_CHANNELS)[number]

export const RECHARGE_ORDER_STATUSES = [
  'pending',
  'scanned',
  'paid',
  'closed',
  'expired',
  'failed',
] as const
export type RechargeOrderStatus = (typeof RECHARGE_ORDER_STATUSES)[number]

/** Integer points credited per yuan. Server is the authority; the client only displays it. */
export const POINTS_PER_YUAN = 100
export const RECHARGE_MIN_YUAN = 1
export const RECHARGE_MAX_YUAN = 5000
export const RECHARGE_PACK_YUAN = [10, 30, 50, 100, 200, 500] as const
/** Unpaid QR lifetime. */
export const RECHARGE_TTL_MS = 15 * 60 * 1000

export const PAY_CHANNEL_TITLE: Record<PayChannel, string> = {
  alipay: '支付宝',
  wechat: '微信支付',
}

export const PAY_CHANNEL_SCAN: Record<PayChannel, string> = {
  alipay: '前往支付宝完成支付',
  wechat: '打开微信，扫一扫完成支付',
}

/** Signed Alipay website checkout. The browser opens it; it is not a collection QR. */
export function isAlipayCheckoutUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.searchParams.get('method') === 'alipay.trade.page.pay'
  } catch {
    return false
  }
}

export const RECHARGE_STATUS_LABEL: Record<RechargeOrderStatus, string> = {
  pending: '待支付',
  scanned: '已扫码',
  paid: '已到账',
  closed: '已关闭',
  expired: '已过期',
  failed: '支付失败',
}

export type RechargePack = {
  yuan: number
  points: number
}

export type PayChannelOffer = {
  channel: PayChannel
  title: string
  available: boolean
  /** Short user-facing reason when the channel cannot take payment. */
  unavailableReason: string | null
}

export type RechargeOrder = {
  id: string
  channel: PayChannel
  /** Integer fen. */
  amountFen: number
  points: number
  status: RechargeOrderStatus
  /** Present only while the order can still be paid. */
  codeUrl: string | null
  expiresAt: string
  createdAt: string
  paidAt: string | null
  failureReason: string | null
}

export type CreateRechargeRequest = {
  yuan: number
  channel: PayChannel
}

export type RechargeOrderListFilter = 'all' | 'open' | 'paid'

export type WalletHome = {
  pointsBalance: number
  pointsPerYuan: number
  minYuan: number
  maxYuan: number
  ttlMinutes: number
  packs: RechargePack[]
  channels: PayChannelOffer[]
  openOrder: RechargeOrder | null
  /** Points spent in the last 30 days. Positive. */
  spent30: number
  /** Points credited in the last 30 days. Positive. */
  credited30: number
  /** Newest movements, debits and credits together. */
  recent: PointsLedgerEntry[]
  recentDebits: PointsLedgerEntry[]
  recentCredits: PointsLedgerEntry[]
}

export function isPayChannel(value: unknown): value is PayChannel {
  return value === 'alipay' || value === 'wechat'
}

export function parsePayChannel(value: unknown): PayChannel | null {
  return isPayChannel(value) ? value : null
}

export function channelClosedMessage(channel: PayChannel): string {
  return channel === 'alipay' ? '支付宝暂未开通' : '微信支付暂未开通'
}

export function rechargePacks(
  pointsPerYuan = POINTS_PER_YUAN,
): RechargePack[] {
  return RECHARGE_PACK_YUAN.map((yuan) => ({
    yuan,
    points: yuan * pointsPerYuan,
  }))
}

/** Integer yuan inside the cashier bounds. */
export function parseRechargeYuan(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < RECHARGE_MIN_YUAN || value > RECHARGE_MAX_YUAN) return null
  return value
}

export function pointsForYuan(
  yuan: number,
  pointsPerYuan = POINTS_PER_YUAN,
): number {
  return yuan * pointsPerYuan
}

export function fenToYuanString(fen: number): string {
  const abs = Math.abs(Math.trunc(fen))
  return `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** Parse a yuan amount from a provider payload. Rejects more than 2 decimal places. */
export function yuanStringToFen(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  const yuan = Number(match[1])
  const frac = (match[2] ?? '').padEnd(2, '0')
  if (!Number.isSafeInteger(yuan)) return null
  return yuan * 100 + Number(frac)
}

export function paymentAmountMatches(
  orderFen: number,
  reportedFen: number,
): boolean {
  return (
    Number.isInteger(orderFen) &&
    orderFen > 0 &&
    Number.isInteger(reportedFen) &&
    orderFen === reportedFen
  )
}

export function isRechargeOrderId(value: string): boolean {
  return /^rch_[0-9a-f]{24}$/.test(value)
}

export function rechargeOrderPayable(
  order: { status: RechargeOrderStatus; expiresAt: string },
  now = Date.now(),
): boolean {
  if (order.status !== 'pending' && order.status !== 'scanned') return false
  const expires = new Date(order.expiresAt).getTime()
  return Number.isFinite(expires) && expires > now
}

/** Drop the QR payload once the order can no longer be paid. */
export function presentRechargeOrder(
  order: RechargeOrder,
  now = Date.now(),
): RechargeOrder {
  if (rechargeOrderPayable(order, now) && order.codeUrl) return order
  return { ...order, codeUrl: null }
}

/** Admin recharge merchant profile. Secret plaintext never appears on this shape. */
export type AdminPaySettings = {
  notifyBase: string
  pointsPerYuan: number
  alipayAppId: string
  alipayGateway: string
  alipayPrivateKeyConfigured: boolean
  alipayPublicKeyConfigured: boolean
  alipayReady: boolean
  wechatAppId: string
  wechatMchId: string
  wechatMchSerial: string
  wechatPrivateKeyConfigured: boolean
  wechatPlatformSerial: string
  wechatPlatformCertConfigured: boolean
  wechatApiV3KeyConfigured: boolean
  wechatApiBase: string
  wechatReady: boolean
}

/** Write-only secrets: omit or blank keeps the stored ciphertext. */
export type UpdateAdminPaySettings = {
  notifyBase: string
  alipayAppId: string
  alipayGateway: string
  alipayPrivateKey?: string
  alipayPublicKey?: string
  wechatAppId: string
  wechatMchId: string
  wechatMchSerial: string
  wechatPrivateKey?: string
  wechatPlatformSerial: string
  wechatPlatformCert?: string
  wechatApiV3Key?: string
  wechatApiBase: string
}
