/** Catalog DTOs for aicgy product-set packs on object storage. */

export type ProductSetSummary = {
  id: string
  group: string
  name: string
  count: number
  /** Short-lived signed GET for cover thumb. */
  coverUrl: string | null
  /** Object-store key for coverUrl — stabilizes client signed-URL reuse. */
  coverKey?: string | null
}

export type ProductSetScene = {
  name: string
  thumbUrl: string
  imageUrl?: string | null
  /** Object-store key for full image (aicgy/…); preferred for proxied download. */
  imageKey?: string | null
  /** Object-store key for thumb; fallback when imageKey absent. */
  thumbKey?: string | null
}

export type ProductSetDetail = ProductSetSummary & {
  scenes: ProductSetScene[]
}

export type ProductSetListResponse = {
  groups: string[]
  sets: ProductSetSummary[]
}
