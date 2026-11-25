/**
 * User-facing job card titles.
 * A product image with a SKU wins (`品牌 货号`); otherwise the Chinese feature name.
 * Ledger copy stays on `jobLedgerLabels` — this is not a billing label.
 */

export type JobSourceLabel = {
  brand: string
  sku: string
}

const FEATURE_NAME: Record<string, string> = {
  'effectgen/effect': '商品替换',
  'imagegen/one-to-one-replace': '商品替换',
  'effectgen/boots': '靴筒效果',
  'effectgen/white-bg': '白底图',
  'imagegen/white-bg': '白底图',
  'effectgen/model-white': '白底模特',
  'effectgen/buyer-show': '种草素材',
  'imagegen/buyer-show': '种草素材',
  'effectgen/model-studio': '虚拟模特',
  'imagegen/bg-replace': '白底模特',
  'imagegen/creative': '创意生图',
  'imagegen/product-set': '商品套图',
  'imagegen/selling': '卖点合图',
  'videogen/generate': '视频生成',
  'videogen/creative': '创意成片',
  'replicate/generate': '复刻生成',
  'replicate/recognize': '复刻识字',
  'replicate/pack': '数据包',
  'replicate/product': '新产品',
  'replicate/template': '模板',
  'replicate/export': '打包导出',
}

export function jobDisplayName(module: string, feature: string): string {
  return FEATURE_NAME[`${module}/${feature}`] ?? '生成任务'
}

/** Keep entries that have a SKU. Same brand + SKU collapses to one. */
export function parseSourceLabels(raw: unknown): JobSourceLabel[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: JobSourceLabel[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const sku = typeof rec.sku === 'string' ? rec.sku.trim() : ''
    if (!sku) continue
    const brand = typeof rec.brand === 'string' ? rec.brand.trim() : ''
    const key = `${brand}\0${sku}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ brand, sku })
  }
  return out.length > 0 ? out : undefined
}

export function collectSourceLabels(
  refs: readonly { brand?: string | null; sku?: string | null }[],
): JobSourceLabel[] | undefined {
  return parseSourceLabels(
    refs.map((ref) => ({
      brand: ref.brand ?? '',
      sku: ref.sku ?? '',
    })),
  )
}

/** Union of `sourceLabels` across batch unit inputs. */
export function mergeSourceLabels(
  inputs: readonly unknown[],
): JobSourceLabel[] | undefined {
  const rows: unknown[] = []
  for (const input of inputs) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) continue
    const list = (input as { sourceLabels?: unknown }).sourceLabels
    if (Array.isArray(list)) rows.push(...list)
  }
  return parseSourceLabels(rows)
}

export function formatSourceLabels(
  labels: readonly JobSourceLabel[],
): string {
  return labels
    .map((label) => (label.brand ? `${label.brand} ${label.sku}` : label.sku))
    .join('、')
}

function labelsFromInput(input: unknown): JobSourceLabel[] | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return undefined
  }
  const bag = input as Record<string, unknown>
  const listed = parseSourceLabels(bag.sourceLabels)
  if (listed) return listed
  const sku = typeof bag.sku === 'string' ? bag.sku.trim() : ''
  if (!sku) return undefined
  const brand = typeof bag.brand === 'string' ? bag.brand.trim() : ''
  return [{ brand, sku }]
}

export function jobCardTitle(args: {
  module: string
  feature: string
  input?: unknown
}): string {
  const labels = labelsFromInput(args.input)
  if (labels) return formatSourceLabels(labels)
  return jobDisplayName(args.module, args.feature)
}

const OUTPUT_LABEL_KEYS = [
  'shotLabel',
  'angleLabel',
  'label',
  'poseName',
  'fileName',
] as const

/** First still-level label on an output. Empty strings are skipped. */
export function outputDisplayLabel(meta: unknown): string | undefined {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined
  const rec = meta as Record<string, unknown>
  for (const key of OUTPUT_LABEL_KEYS) {
    const value = rec[key]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed) return trimmed
  }
  return undefined
}

/** Card title for one generated file. A still label wins; otherwise the job title. */
export function historyCardTitle(args: {
  module: string
  feature: string
  input?: unknown
  meta?: unknown
}): string {
  return outputDisplayLabel(args.meta) ?? jobCardTitle(args)
}

/** First SKU on the job, for grouping. Null when the job has none. */
export function primaryJobSku(input: unknown): string | null {
  return labelsFromInput(input)?.[0]?.sku ?? null
}
