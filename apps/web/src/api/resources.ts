import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type Asset,
  type AssetSort,
  type CreateAssetRequest,
  type CreateProductRequest,
  type CreateTemplateRequest,
  type Page,
  type Product,
  type ProductSetDetail,
  type ProductSetListResponse,
  type Template,
} from '@vertexidea/shared'
import { apiFetch } from './client'

function withQuery(
  path: string,
  opts: {
    q?: string
    page?: number
    pageSize?: number
    kind?: string
    tag?: string
    sort?: string
  } = {},
) {
  const search = new URLSearchParams()
  if (opts.q) search.set('q', opts.q)
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  if (opts.kind) search.set('kind', opts.kind)
  if (opts.tag) search.set('tag', opts.tag)
  if (opts.sort) search.set('sort', opts.sort)
  const qs = search.toString()
  return `${path}${qs ? `?${qs}` : ''}`
}

export function fetchProducts(
  token: string,
  opts: { q?: string; page?: number; pageSize?: number } = {},
): Promise<Page<Product>> {
  return apiFetch<Page<Product>>(withQuery(ApiPath.products, opts), {
    method: 'GET',
    token,
  })
}

export function createProduct(
  token: string,
  body: CreateProductRequest,
  idempotencyKey: string,
): Promise<Product> {
  return apiFetch<Product>(ApiPath.products, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchTemplates(
  token: string,
  opts: {
    q?: string
    page?: number
    pageSize?: number
    kind?: string
    tag?: string
  } = {},
): Promise<Page<Template>> {
  return apiFetch<Page<Template>>(withQuery(ApiPath.templates, opts), {
    method: 'GET',
    token,
  })
}

export function createTemplate(
  token: string,
  body: CreateTemplateRequest,
  idempotencyKey: string,
): Promise<Template> {
  return apiFetch<Template>(ApiPath.templates, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchAssets(
  token: string,
  opts: {
    q?: string
    page?: number
    pageSize?: number
    kind?: string
    sort?: AssetSort
  } = {},
): Promise<Page<Asset>> {
  return apiFetch<Page<Asset>>(withQuery(ApiPath.assets, opts), {
    method: 'GET',
    token,
  })
}

export function createAsset(
  token: string,
  body: CreateAssetRequest,
  idempotencyKey: string,
): Promise<Asset> {
  return apiFetch<Asset>(ApiPath.assets, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchProductSets(
  token: string,
  opts: { group?: string; q?: string } = {},
): Promise<ProductSetListResponse> {
  const search = new URLSearchParams()
  if (opts.group && opts.group !== 'all') search.set('group', opts.group)
  if (opts.q) search.set('q', opts.q)
  const qs = search.toString()
  return apiFetch<ProductSetListResponse>(
    `${ApiPath.catalogProductSets}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}

export function fetchProductSet(
  token: string,
  group: string,
  id: string,
): Promise<ProductSetDetail> {
  return apiFetch<ProductSetDetail>(
    ApiPath.catalogProductSet(
      encodeURIComponent(group),
      encodeURIComponent(id),
    ),
    { method: 'GET', token },
  )
}
