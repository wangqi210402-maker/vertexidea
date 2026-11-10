export type ProductStatus = 'draft' | 'active' | 'archived'

/** Shot / angle taxonomy for product assets (shore-aligned). */
export type ProductAssetAngle =
  | 'hero'
  | 'side'
  | 'heel'
  | 'toe'
  | 'sole'
  | 'detail'
  | 'pair'
  | 'other'

export const PRODUCT_ASSET_ANGLES: readonly {
  value: ProductAssetAngle
  label: string
}[] = [
  { value: 'hero', label: '主视角' },
  { value: 'side', label: '侧面' },
  { value: 'heel', label: '后跟' },
  { value: 'toe', label: '鞋头' },
  { value: 'sole', label: '鞋底' },
  { value: 'detail', label: '细节' },
  { value: 'pair', label: '成双' },
  { value: 'other', label: '其他' },
] as const

export function defaultTitleForAngle(
  angle: ProductAssetAngle | string,
  index: number,
): string {
  const hit = PRODUCT_ASSET_ANGLES.find((a) => a.value === angle)
  if (hit) return hit.label
  return `素材 ${index + 1}`
}

/** Asset row already uploaded via presign → PUT (objectKey in tenant scope). */
export type ProductAssetInput = {
  objectKey: string
  /** Optional web preview sibling (`.thumb.webp`); grids prefer this. */
  thumbObjectKey?: string | null
  label: string
  angle?: ProductAssetAngle | string | null
  isPrimary?: boolean
  sortOrder?: number
}

export type Product = {
  id: string
  name: string
  sku?: string | null
  /** Brand / category label (shore `category`). */
  category: string
  status: ProductStatus
  coverAssetId?: string | null
  /**
   * Signed cover for grids — prefers `coverThumbObjectKey` when present.
   */
  coverUrl?: string | null
  /** Cover original object key for zip download / lightbox (tenant-scoped). */
  coverObjectKey?: string | null
  /** Cover web-preview object key (grids). */
  coverThumbObjectKey?: string | null
  assetCount: number
  tags: string[]
  createdAt: string
  updatedAt: string
}

export type ProductDetailAsset = {
  id: string
  /** Signed original for lightbox / job input. */
  url: string
  /** Signed web preview for grids; falls back to `url` when missing. */
  thumbUrl?: string | null
  label: string
  objectKey: string
  thumbObjectKey?: string | null
  isPrimary: boolean
  angle: string | null
  sortOrder: number
}

export type ProductDetail = Product & {
  assets: ProductDetailAsset[]
}

export type CreateProductRequest = {
  name: string
  sku?: string | null
  category?: string | null
  tags?: string[]
  coverAssetId?: string | null
  /** When set, creates product_assets and sets cover from primary. */
  assets?: ProductAssetInput[]
}

export type UpdateProductRequest = {
  name?: string
  sku?: string | null
  category?: string | null
  status?: ProductStatus
  tags?: string[]
  coverAssetId?: string | null
}

export type DeleteProductsRequest = {
  ids: string[]
}

export type DeleteProductsResult = {
  deleted: string[]
}

export type AddProductAssetsRequest = {
  assets: ProductAssetInput[]
}

export type UpdateProductAssetRequest = {
  label?: string
  isPrimary?: boolean
}

export type ProductCategory = {
  id: string
  name: string
  builtIn: boolean
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type CreateProductCategoryRequest = {
  name: string
}

/** Browser → API: stream object bytes for download / zip (auth + tenant ACL). */
export type ExportDownloadRequest = {
  objectKey: string
  filename?: string | null
}
