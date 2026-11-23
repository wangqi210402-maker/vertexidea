import type { PricedCostView } from '../domain/model-cost.js'
import type { VertexProductCategory } from '../domain/vertex-products.js'
import type { BillUnit } from '../domain/channels.js'

/** Workbench catalog row — enabled product quote only (no secrets). */
export type CatalogProduct = {
  code: string
  category: VertexProductCategory
  name: string
  /** Flat price, or the default resolution's price once tiers are saved. */
  points: number
  /** Null until resolution prices are saved. Then the flat points apply to every resolution. */
  tiers: Record<string, number> | null
  billUnit: BillUnit
}

export type AdminProductPriceTier = {
  resolution: string
  /** Null when a saved card omitted this resolution. */
  points: number | null
  /** Upstream cost of one task at this resolution. */
  costViews: PricedCostView[]
}

/** Admin / API row: registry metadata ⋈ DB points. */
export type AdminProductPrice = {
  code: string
  category: VertexProductCategory
  /** Display name from registry (or DB name override). */
  name: string
  /** Default resolution price. Flat amount until tiers are saved. */
  points: number
  /** True when no resolution card is stored yet. */
  flat: boolean
  tiers: AdminProductPriceTier[]
  billUnit: BillUnit
  enabled: boolean
  updatedAt?: string
}

export type UpsertProductPriceRequest = {
  /** Resolution token → per-task points. Must cover every resolution the product offers. */
  tiers: Record<string, number>
  enabled?: boolean
  name?: string
}

export type ListProductPricesQuery = {
  category?: VertexProductCategory
}
