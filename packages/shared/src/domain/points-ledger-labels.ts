/**
 * User-facing points ledger labels — project name + billing category.
 * Used when writing job debits and when rendering (incl. legacy English rows).
 */

import type { PointsLedgerEntry } from './me.js'
import {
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
  replicate: '商品复刻',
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
  replicate: '商品复刻',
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
  'effectgen/buyer-show': '买家秀',
  'imagegen/buyer-show': '买家秀',
  'effectgen/model-studio': '虚拟模特',
  'imagegen/product-set': '商品套图',
  'imagegen/selling': '卖点合图',
  'imagegen/one-to-one-replace': '商品替换',
  'videogen/generate': '视频生成',
  'videogen/creative': '创意成片',
  'replicate/generate': '复刻生成',
  'effectgen/effect': '效果图',
  'effectgen/boots': '靴筒效果',
  'effectgen/white-bg': '白底图',
  'imagegen/white-bg': '白底图',
  creative: '创意生图',
  'bg-replace': '白底模特',
  'model-white': '白底模特',
  'buyer-show': '买家秀',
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
