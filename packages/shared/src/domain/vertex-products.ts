/**
 * Vertex Imagine（顶点创想）product registry — static metadata, no secrets / points.
 * User-facing per-call price lives in DB `product_prices`; upstream model_prices
 * must not bill product workflows.
 */

import type { ModuleId } from '../modules/ids.js'
import { isPointsAmount } from './model-billing.js'

export const VertexProductCategory = {
  VertexImagine: 'vertex_imagine',
} as const

export type VertexProductCategory =
  (typeof VertexProductCategory)[keyof typeof VertexProductCategory]

export const VERTEX_PRODUCT_CATEGORY_LABEL: Record<
  VertexProductCategory,
  string
> = {
  vertex_imagine: '顶点创想',
}

export type VertexBillMode = 'product'

export type VertexComposerKind =
  | 'effect_swap'
  | 'white_bg'
  | 'model_white'
  | 'buyer_show'
  | 'model_studio'

export type VertexProductLocks = {
  ratio: string
  ratioLocked: boolean
  defaultResolution: '1K' | '2K' | '4K'
  resolutions: readonly ('1K' | '2K' | '4K')[]
  count: number
}

export type VertexProductPipeline = {
  module: ModuleId
  feature: string
}

export type VertexProductUiEntry = {
  module: ModuleId
  feature: string
}

export type VertexProductDef = {
  code: string
  category: VertexProductCategory
  displayName: string
  billMode: VertexBillMode
  pipeline: VertexProductPipeline
  composer: VertexComposerKind
  locks: VertexProductLocks
  uiEntry: VertexProductUiEntry
  /** Default points when seeding product_prices (admin may override). */
  defaultPoints: number
}

/** First-party product: 顶点替换 → effectgen still-swap pipeline. */
export const VERTEX_REPLACE_CODE = 'vertex.replace' as const

/** First-party product: 详情页复刻 → replicate still-swap pipeline. Price is per still. */
export const VERTEX_REPLICATE_CODE = 'vertex.replicate' as const

/** First-party product: 白底图 → one recognition, N angle stills. Price is per angle. */
export const VERTEX_WHITE_BG_CODE = 'vertex.white-bg' as const

/** First-party product: 白底模特 → one shoe recognition, then DeepSeek writes each stand and sit. Price is per still. */
export const VERTEX_MODEL_WHITE_CODE = 'vertex.model-white' as const

/** First-party product: 种草素材 → 一次识图，每张单独写提示词再出图. Price is per still. */
export const VERTEX_BUYER_SHOW_CODE = 'vertex.buyer-show' as const

/** First-party product: 虚拟模特 → text-to-image model design. Price is per still. */
export const VERTEX_MODEL_STUDIO_CODE = 'vertex.model-studio' as const

export const VERTEX_PRODUCTS: readonly VertexProductDef[] = [
  {
    code: VERTEX_REPLACE_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '顶点替换',
    billMode: 'product',
    pipeline: { module: 'effectgen', feature: 'effect' },
    composer: 'effect_swap',
    locks: {
      ratio: 'auto',
      ratioLocked: true,
      defaultResolution: '2K',
      resolutions: ['1K', '2K', '4K'],
      count: 1,
    },
    uiEntry: { module: 'imagegen', feature: 'one-to-one-replace' },
    defaultPoints: 40,
  },
  {
    code: VERTEX_REPLICATE_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '详情页复刻',
    billMode: 'product',
    pipeline: { module: 'replicate', feature: 'generate' },
    composer: 'effect_swap',
    locks: {
      ratio: 'auto',
      ratioLocked: true,
      defaultResolution: '2K',
      resolutions: ['1K', '2K', '4K'],
      count: 1,
    },
    uiEntry: { module: 'replicate', feature: 'generate' },
    defaultPoints: 40,
  },
  {
    code: VERTEX_WHITE_BG_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '白底图',
    billMode: 'product',
    pipeline: { module: 'effectgen', feature: 'white-bg' },
    composer: 'white_bg',
    locks: {
      ratio: '1:1',
      ratioLocked: true,
      defaultResolution: '2K',
      resolutions: ['2K', '4K'],
      count: 6,
    },
    uiEntry: { module: 'imagegen', feature: 'white-bg' },
    defaultPoints: 40,
  },
  {
    code: VERTEX_MODEL_WHITE_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '白底模特',
    billMode: 'product',
    pipeline: { module: 'effectgen', feature: 'model-white' },
    composer: 'model_white',
    locks: {
      ratio: '2:3',
      ratioLocked: true,
      defaultResolution: '2K',
      resolutions: ['1K', '2K', '4K'],
      count: 2,
    },
    uiEntry: { module: 'imagegen', feature: 'bg-replace' },
    defaultPoints: 40,
  },
  {
    code: VERTEX_BUYER_SHOW_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '种草素材',
    billMode: 'product',
    pipeline: { module: 'effectgen', feature: 'buyer-show' },
    composer: 'buyer_show',
    locks: {
      ratio: 'auto',
      ratioLocked: false,
      defaultResolution: '2K',
      resolutions: ['1K', '2K', '4K'],
      count: 4,
    },
    uiEntry: { module: 'imagegen', feature: 'buyer-show' },
    defaultPoints: 40,
  },
  {
    code: VERTEX_MODEL_STUDIO_CODE,
    category: VertexProductCategory.VertexImagine,
    displayName: '虚拟模特',
    billMode: 'product',
    pipeline: { module: 'effectgen', feature: 'model-studio' },
    composer: 'model_studio',
    locks: {
      ratio: '2:3',
      ratioLocked: true,
      defaultResolution: '2K',
      resolutions: ['1K', '2K'],
      count: 2,
    },
    uiEntry: { module: 'library', feature: 'model-studio' },
    defaultPoints: 40,
  },
] as const

const BY_CODE = new Map(VERTEX_PRODUCTS.map((p) => [p.code, p]))

export function getVertexProduct(code: string): VertexProductDef | undefined {
  return BY_CODE.get(code)
}

export function listVertexProductsByCategory(
  category: VertexProductCategory,
): VertexProductDef[] {
  return VERTEX_PRODUCTS.filter((p) => p.category === category)
}

/**
 * Resolve product code for a createJob module/feature pair.
 * Matches either pipeline target or uiEntry (imagegen feature that submits effectgen).
 */
export function resolveProductCodeForJob(
  module: string,
  feature: string,
): string | undefined {
  for (const p of VERTEX_PRODUCTS) {
    if (p.pipeline.module === module && p.pipeline.feature === feature) {
      return p.code
    }
    if (p.uiEntry.module === module && p.uiEntry.feature === feature) {
      return p.code
    }
  }
  return undefined
}

export function getVertexProductForJob(
  module: string,
  feature: string,
): VertexProductDef | undefined {
  const code = resolveProductCodeForJob(module, feature)
  return code ? getVertexProduct(code) : undefined
}

export type ProductBillingResolution = '1K' | '2K' | '4K'

/** Resolutions the composer offers for this product. Unknown products return none. */
export function productBillingResolutions(
  code: string,
): readonly ProductBillingResolution[] {
  return getVertexProduct(code)?.locks.resolutions ?? []
}

/** Canonical resolution when it is one this product sells. */
export function matchProductResolution(
  code: string,
  resolution?: string | null,
): ProductBillingResolution | null {
  const wanted = resolution?.trim().toUpperCase()
  if (!wanted) return null
  return (
    productBillingResolutions(code).find((item) => item.toUpperCase() === wanted) ??
    null
  )
}

/**
 * Per-task points at one resolution.
 * No saved tiers means the flat points apply. A resolution the product does not offer is null.
 */
export function quoteProductTier(input: {
  code: string
  points: number
  tiers: Record<string, number> | null
  resolution?: string | null
}): { points: number; resolution: ProductBillingResolution } | null {
  const resolution = matchProductResolution(input.code, input.resolution)
  if (!resolution) return null
  if (!input.tiers) return { points: input.points, resolution }
  const points = input.tiers[resolution]
  if (!isPointsAmount(points)) return null
  return { points, resolution }
}
