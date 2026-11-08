/** Catalog DTOs for aicgy product-set packs on object storage (signed URLs only). */

export type ProductSetSummary = {
  id: string
  group: string
  name: string
  count: number
  /** Short-lived signed GET for cover thumb. */
  coverUrl: string | null
}

export type ProductSetScene = {
  name: string
  thumbUrl: string
  imageUrl?: string | null
}

export type ProductSetDetail = ProductSetSummary & {
  scenes: ProductSetScene[]
}

export type ProductSetListResponse = {
  groups: string[]
  sets: ProductSetSummary[]
}
