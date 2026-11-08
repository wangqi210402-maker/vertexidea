import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminProductPrice,
  type UpsertProductPriceRequest,
  type VertexProductCategory,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminProductPrices(
  token: string,
  category?: VertexProductCategory,
): Promise<{ items: AdminProductPrice[] }> {
  const q =
    category != null
      ? `?category=${encodeURIComponent(category)}`
      : ''
  return apiFetch<{ items: AdminProductPrice[] }>(
    `${ApiPath.adminProductPrices}${q}`,
    { method: 'GET', token },
  )
}

export function putAdminProductPrice(
  token: string,
  code: string,
  body: UpsertProductPriceRequest,
  idempotencyKey: string,
): Promise<AdminProductPrice> {
  return apiFetch<AdminProductPrice>(ApiPath.adminProductPrice(code), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
