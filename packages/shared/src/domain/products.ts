export type ProductStatus = 'draft' | 'active' | 'archived'

export type Product = {
  id: string
  name: string
  sku?: string | null
  status: ProductStatus
  coverAssetId?: string | null
  coverUrl?: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

export type CreateProductRequest = {
  name: string
  sku?: string | null
  tags?: string[]
  coverAssetId?: string | null
}

export type UpdateProductRequest = {
  name?: string
  sku?: string | null
  status?: ProductStatus
  tags?: string[]
  coverAssetId?: string | null
}
