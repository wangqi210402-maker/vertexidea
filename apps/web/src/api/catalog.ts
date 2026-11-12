import {
  ApiPath,
  type CatalogModel,
  type CatalogProduct,
  type ModelModality,
  type VertexProductCategory,
} from '@vertexidea/shared'
import { apiFetch } from './client'

/** Product model picker — server returns only routable rows (guest-readable). */
export function fetchCatalogModels(
  token?: string | null,
  modality?: ModelModality,
): Promise<{ items: CatalogModel[] }> {
  const qs = modality ? `?modality=${encodeURIComponent(modality)}` : ''
  return apiFetch<{ items: CatalogModel[] }>(`${ApiPath.catalogModels}${qs}`, {
    method: 'GET',
    token: token ?? undefined,
  })
}

/** Vertex product per-call quotes for workbench composers (guest-readable). */
export function fetchCatalogProducts(
  token?: string | null,
  category?: VertexProductCategory,
): Promise<{ items: CatalogProduct[] }> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : ''
  return apiFetch<{ items: CatalogProduct[] }>(
    `${ApiPath.catalogProducts}${qs}`,
    { method: 'GET', token: token ?? undefined },
  )
}
