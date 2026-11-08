import type { VertexProductCategory } from '../domain/vertex-products.js'
import type { BillUnit } from '../domain/channels.js'

/** Workbench catalog row — enabled product quote only (no secrets). */
export type CatalogProduct = {
  code: string
  category: VertexProductCategory
  name: string
  points: number
  billUnit: BillUnit
}

/** Admin / API row: registry metadata ⋈ DB points. */
export type AdminProductPrice = {
  code: string
  category: VertexProductCategory
  /** Display name from registry (or DB name override). */
  name: string
  points: number
  billUnit: BillUnit
  enabled: boolean
  updatedAt?: string
}

export type UpsertProductPriceRequest = {
  points: number
  enabled?: boolean
  name?: string
}

export type ListProductPricesQuery = {
  category?: VertexProductCategory
}
