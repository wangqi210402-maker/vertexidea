export type AssetKind = 'image' | 'video' | 'file' | 'other'

export type Asset = {
  id: string
  name: string
  kind: AssetKind
  mimeType: string
  /** Byte size; server-validated. */
  sizeBytes: number
  url: string
  /** Product SKU for group view; null when unlinked. */
  sku?: string | null
  width?: number | null
  height?: number | null
  durationMs?: number | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

export type AssetSort = 'new' | 'old' | 'big' | 'small'

export type CreateAssetRequest = {
  name: string
  kind: AssetKind
  mimeType: string
  sizeBytes: number
  url: string
  sku?: string | null
  width?: number | null
  height?: number | null
  durationMs?: number | null
  tags?: string[]
}
