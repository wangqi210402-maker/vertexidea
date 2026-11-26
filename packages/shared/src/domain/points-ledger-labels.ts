/**
 * User-facing points ledger labels — project name + billing category.
 * Used when writing job debits and when rendering (incl. legacy English rows).
 */

import type { PointsLedgerEntry } from './me.js'
import {
  VERTEX_PRODUCTS,
  VERTEX_PRODUCT_CATEGORY_LABEL,
  getVertexProductForJob,
} from './vertex-products.js'

export type JobLedgerLabels = {
  /** 项目名称 — what the user paid for (product / feature). */
  projectName: string
  /** 扣费类目 — product line or module family. */
  category: string
}

const MODULE_CATEGORY: Record<string, string> = {
  imagegen: '生图',
  videogen: '视频生成',
  effectgen: '顶点创想',
  replicate: '详情页复刻',
  products: '商品库',
  assets: '素材库',
  jobs: '任务中心',
}

/** Legacy category keys written before Chinese labels. */
const LEGACY_CATEGORY: Record<string, string> = {
  vertex_imagine: '顶点创想',
  imagegen: '生图',
  videogen: '视频生成',
  effectgen: '顶点创想',
  replicate: '详情页复刻',
  job: '任务',
  credit: '入账',
  debit: '消耗',
}

/** Legacy reasons written by an older seed. */
const LEGACY_REASON: Record<string, string> = {
  'Seed trial points': '试用积分',
}

/** Prefer `module/feature` keys; fall back to bare feature id. */
const FEATURE_PROJECT: Record<string, string> = {
  'imagegen/creative': '创意生图',
  'imagegen/bg-replace': '白底模特',
  'effectgen/model-white': '白底模特',
  'effectgen/buyer-show': '种草素材',
  'imagegen/buyer-show': '种草素材',
  'effectgen/model-studio': '虚拟模特',
  'imagegen/product-set': '商品套图',
  'imagegen/selling': '卖点合图',
  'imagegen/one-to-one-replace': '商品替换',
  'videogen/generate': '视频生成',
  'videogen/creative': '创意成片',
  'replicate/generate': '复刻生成',
  'replicate/recognize': '复刻识字',
  'effectgen/effect': '效果图',
  'effectgen/boots': '靴筒效果',
  'effectgen/white-bg': '白底图',
  'imagegen/white-bg': '白底图',
  creative: '创意生图',
  'bg-replace': '白底模特',
  'model-white': '白底模特',
  'buyer-show': '种草素材',
  'model-studio': '虚拟模特',
  'product-set': '商品套图',
  selling: '卖点合图',
  'one-to-one-replace': '商品替换',
  effect: '效果图',
  boots: '靴筒效果',
  'white-bg': '白底图',
  pack: '数据包',
  product: '新产品',
  template: '模板',
  export: '打包导出',
}

const LEGACY_JOB_DEBIT = /^Job debit ([^/\s]+)\/(\S+)$/i

export function jobLedgerLabels(
  module: string,
  feature: string,
): JobLedgerLabels {
  const product = getVertexProductForJob(module, feature)
  if (product) {
    return {
      projectName: product.displayName,
      category: VERTEX_PRODUCT_CATEGORY_LABEL[product.category],
    }
  }

  const projectName =
    FEATURE_PROJECT[`${module}/${feature}`] ??
    FEATURE_PROJECT[feature] ??
    `${module}/${feature}`

  return {
    projectName,
    category: MODULE_CATEGORY[module] ?? '任务',
  }
}

/** Admin task list: Chinese module and feature, same words as the ledger. */
export function jobPlaceLabel(module: string, feature: string): string {
  const labels = jobLedgerLabels(module, feature)
  if (labels.category === labels.projectName) return labels.projectName
  return `${labels.category} / ${labels.projectName}`
}

/**
 * Normalize a ledger row for display / CSV.
 * Rewrites legacy `Job debit module/feature` + English category keys.
 */
export function formatPointsLedgerEntry(entry: PointsLedgerEntry): JobLedgerLabels {
  const legacy = LEGACY_JOB_DEBIT.exec(entry.reason.trim())
  if (legacy) {
    return jobLedgerLabels(legacy[1]!, legacy[2]!)
  }

  const reason = entry.reason.trim()
  return {
    projectName: LEGACY_REASON[reason] ?? (reason || '—'),
    category: LEGACY_CATEGORY[entry.category] ?? entry.category,
  }
}

/** Admin ledger row kind. Grant and deduct are both operator adjustments. */
export const ADMIN_LEDGER_FLOWS = [
  'recharge',
  'debit',
  'admin_grant',
  'admin_deduct',
] as const

export type AdminLedgerFlow = (typeof ADMIN_LEDGER_FLOWS)[number]

export const ADMIN_LEDGER_FLOW_LABEL: Record<AdminLedgerFlow, string> = {
  recharge: '充值',
  debit: '扣费',
  admin_grant: '管理员赠送',
  admin_deduct: '管理员扣减',
}

export type AdminLedgerView = {
  flow: AdminLedgerFlow
  /** 项目名称 */
  projectName: string
  /** 类目. Empty when the row has none (operator adjustments). */
  itemName: string
  /** 备注. Operator reason, otherwise null. */
  note: string | null
}

const OPS_PROJECT = '运营调整'
const RECHARGE_PROJECT = '充值'
const RECHARGE_CATEGORY = '充值'
const CHANNEL_WECHAT = '微信'
const CHANNEL_ALIPAY = '支付宝'

export function parseAdminLedgerFlow(value: unknown): AdminLedgerFlow | undefined {
  if (
    value === 'recharge' ||
    value === 'debit' ||
    value === 'admin_grant' ||
    value === 'admin_deduct'
  ) {
    return value
  }
  return undefined
}

const LEDGER_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** `YYYY-MM-DD` when it is a real calendar day, otherwise null. */
export function parseAdminLedgerDay(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = LEDGER_DAY.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return `${match[1]}-${match[2]}-${match[3]}`
}

function shanghaiMidnight(day: string): Date {
  return new Date(`${day}T00:00:00+08:00`)
}

/**
 * Inclusive Shanghai dates. `end` is the next midnight, so the last day is included.
 * A reversed pair is swapped. A missing side is unbounded.
 */
export function adminLedgerDayBounds(
  from: string | null,
  to: string | null,
): { start: Date | null; end: Date | null } {
  let startDay = from
  let endDay = to
  if (startDay && endDay && startDay > endDay) {
    const swap = startDay
    startDay = endDay
    endDay = swap
  }
  return {
    start: startDay ? shanghaiMidnight(startDay) : null,
    end: endDay
      ? new Date(shanghaiMidnight(endDay).getTime() + 86_400_000)
      : null,
  }
}

function shownReason(reason: string): string {
  const trimmed = reason.trim()
  return LEGACY_REASON[trimmed] ?? trimmed
}

function isRecharge(category: string, reason: string): boolean {
  if (category.trim() === RECHARGE_CATEGORY) return true
  return reason === '微信充值' || reason === '支付宝充值'
}

function rechargeItem(reason: string): string {
  if (reason.includes('微信') || /wechat/i.test(reason)) return CHANNEL_WECHAT
  return CHANNEL_ALIPAY
}

function isOperatorAdjust(category: string): boolean {
  return category.trim() === OPS_PROJECT
}

function operatorView(
  flow: 'admin_grant' | 'admin_deduct',
  reason: string,
): AdminLedgerView {
  const note = shownReason(reason)
  return {
    flow,
    projectName: OPS_PROJECT,
    itemName: '',
    note: note.length > 0 ? note : null,
  }
}

/**
 * Admin columns. Debit swaps the user-facing pair:
 * 项目名称 is the product line, 类目 is the feature.
 */
export function classifyAdminLedger(entry: {
  delta: number
  reason: string
  category: string
}): AdminLedgerView {
  const reason = entry.reason.trim()
  const category = entry.category.trim()
  if (isRecharge(category, reason)) {
    return {
      flow: 'recharge',
      projectName: RECHARGE_PROJECT,
      itemName: rechargeItem(reason),
      note: null,
    }
  }
  if (isOperatorAdjust(category) && entry.delta < 0) {
    return operatorView('admin_deduct', reason)
  }
  if (entry.delta > 0) {
    return operatorView('admin_grant', reason)
  }
  const label = formatPointsLedgerEntry({
    id: '',
    delta: entry.delta,
    balanceAfter: 0,
    reason,
    category,
    createdAt: '',
  })
  return {
    flow: 'debit',
    projectName: label.category,
    itemName: label.projectName,
    note: null,
  }
}

export function adminLedgerMatches(
  entry: { delta: number; reason: string; category: string },
  filter: { flow?: AdminLedgerFlow; project?: string; item?: string },
): boolean {
  const view = classifyAdminLedger(entry)
  if (filter.flow && view.flow !== filter.flow) return false
  const project = filter.project?.trim()
  if (project && view.projectName !== project) return false
  const item = filter.item?.trim()
  if (item && view.itemName !== item) return false
  return true
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

function debitProjectNames(): string[] {
  return uniqueSorted([
    ...Object.values(MODULE_CATEGORY),
    ...Object.values(VERTEX_PRODUCT_CATEGORY_LABEL),
    ...Object.values(LEGACY_CATEGORY).filter((label) => label !== '入账'),
    '任务',
  ])
}

function debitItemNames(): string[] {
  return uniqueSorted([
    ...Object.values(FEATURE_PROJECT),
    ...VERTEX_PRODUCTS.map((product) => product.displayName),
  ])
}

/** Closed 项目名称 list for the admin filter. Narrows with 类别. */
export function adminLedgerProjectOptions(flow?: AdminLedgerFlow): string[] {
  if (flow === 'recharge') return [RECHARGE_PROJECT]
  if (flow === 'admin_grant' || flow === 'admin_deduct') return [OPS_PROJECT]
  if (flow === 'debit') return debitProjectNames()
  return uniqueSorted([RECHARGE_PROJECT, OPS_PROJECT, ...debitProjectNames()])
}

/** Closed 类目 list. Operator adjustments have no 类目. */
export function adminLedgerItemOptions(flow?: AdminLedgerFlow): string[] {
  if (flow === 'admin_grant' || flow === 'admin_deduct') return []
  if (flow === 'recharge') return [CHANNEL_ALIPAY, CHANNEL_WECHAT]
  if (flow === 'debit') return debitItemNames()
  return uniqueSorted([CHANNEL_ALIPAY, CHANNEL_WECHAT, ...debitItemNames()])
}
