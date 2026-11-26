import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type Asset,
  type AssetSort,
  type AddProductAssetsRequest,
  type CreateAssetRequest,
  type CreateImageSetGroupRequest,
  type CreateImageSetRequest,
  type CreateProductCategoryRequest,
  type CreateProductRequest,
  type CreateTemplateRequest,
  type DeleteProductsRequest,
  type CreateDetailTemplateFromUploadsRequest,
  type DetailTemplateCatalog,
  type DetailTemplateCategory,
  type DetailTemplateDetail,
  type DetailTemplateList,
  type DetailTemplateSummary,
  type DeleteProductsResult,
  type ImageSetDetail,
  type ImageSetGroup,
  type ImageSetListResponse,
  type Page,
  type Product,
  type ProductCategory,
  type ProductDetail,
  type RegisterImageSetScenesRequest,
  type UpdateImageSetGroupRequest,
  type UpdateImageSetRequest,
  type UpdateImageSetSceneRequest,
  type UpdateProductAssetRequest,
  type ProductSetDetail,
  type ProductSetListResponse,
  type Template,
  type VideoTemplateCatalogResponse,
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
    category?: string
  } = {},
) {
  const search = new URLSearchParams()
  if (opts.q) search.set('q', opts.q)
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  if (opts.kind) search.set('kind', opts.kind)
  if (opts.tag) search.set('tag', opts.tag)
  if (opts.sort) search.set('sort', opts.sort)
  if (opts.category && opts.category !== 'all') {
    search.set('category', opts.category)
  }
  const qs = search.toString()
  return `${path}${qs ? `?${qs}` : ''}`
}

export function fetchProducts(
  token: string,
  opts: {
    q?: string
    category?: string
    page?: number
    pageSize?: number
  } = {},
): Promise<Page<Product>> {
  return apiFetch<Page<Product>>(withQuery(ApiPath.products, opts), {
    method: 'GET',
    token,
  })
}

export function fetchProductDetail(
  token: string,
  id: string,
): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(ApiPath.product(id), {
    method: 'GET',
    token,
  })
}

export function createProduct(
  token: string,
  body: CreateProductRequest,
  idempotencyKey: string,
): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(ApiPath.products, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteProducts(
  token: string,
  body: DeleteProductsRequest,
  idempotencyKey: string,
): Promise<DeleteProductsResult> {
  return apiFetch<DeleteProductsResult>(ApiPath.products, {
    method: 'DELETE',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function addProductAssets(
  token: string,
  productId: string,
  body: AddProductAssetsRequest,
  idempotencyKey: string,
): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(ApiPath.productAssets(productId), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateProductAsset(
  token: string,
  productId: string,
  assetId: string,
  body: UpdateProductAssetRequest,
): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(ApiPath.productAsset(productId, assetId), {
    method: 'PATCH',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteProductAsset(
  token: string,
  productId: string,
  assetId: string,
  idempotencyKey: string,
): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(ApiPath.productAsset(productId, assetId), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchProductCategories(
  token: string,
): Promise<{ items: ProductCategory[] }> {
  return apiFetch<{ items: ProductCategory[] }>(ApiPath.productCategories, {
    method: 'GET',
    token,
  })
}

export function createProductCategory(
  token: string,
  body: CreateProductCategoryRequest,
  idempotencyKey: string,
): Promise<ProductCategory> {
  return apiFetch<ProductCategory>(ApiPath.productCategories, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteProductCategory(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(ApiPath.productCategory(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchTemplates(
  token: string | null | undefined,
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
    token: token ?? undefined,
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

export function fetchGeneratedMedia(
  token: string,
  opts: {
    q?: string
    page?: number
    pageSize?: number
    kind?: string
    sort?: 'new' | 'old'
  } = {},
): Promise<Page<Asset>> {
  return apiFetch<Page<Asset>>(withQuery(ApiPath.generatedMedia, opts), {
    method: 'GET',
    token,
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

export function deleteAsset(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ deleted: string }> {
  return apiFetch<{ deleted: string }>(ApiPath.asset(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchProductSets(
  token?: string | null,
  opts: { group?: string; q?: string } = {},
): Promise<ProductSetListResponse> {
  const search = new URLSearchParams()
  if (opts.group && opts.group !== 'all') search.set('group', opts.group)
  if (opts.q) search.set('q', opts.q)
  const qs = search.toString()
  return apiFetch<ProductSetListResponse>(
    `${ApiPath.catalogProductSets}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token: token ?? undefined },
  )
}

/** Shared system video templates for the videogen wall (guest-readable). */
export function fetchVideoTemplateCatalog(
  token?: string | null,
  opts: {
    q?: string
    category?: string
    page?: number
    pageSize?: number
  } = {},
): Promise<VideoTemplateCatalogResponse> {
  const search = new URLSearchParams()
  if (opts.q) search.set('q', opts.q)
  if (opts.category) search.set('category', opts.category)
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  const qs = search.toString()
  return apiFetch<VideoTemplateCatalogResponse>(
    `${ApiPath.catalogVideoTemplates}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token: token ?? undefined },
  )
}

export function fetchProductSet(
  token: string | null | undefined,
  group: string,
  id: string,
  opts: { preview?: boolean } = {},
): Promise<ProductSetDetail> {
  const search = new URLSearchParams()
  if (opts.preview) search.set('preview', '1')
  const qs = search.toString()
  const path = ApiPath.catalogProductSet(
    encodeURIComponent(group),
    encodeURIComponent(id),
  )
  return apiFetch<ProductSetDetail>(`${path}${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    token: token ?? undefined,
  })
}

export function fetchImageSets(
  token: string,
  opts: { groupId?: string; q?: string } = {},
): Promise<ImageSetListResponse> {
  const search = new URLSearchParams()
  if (opts.groupId && opts.groupId !== 'all') search.set('groupId', opts.groupId)
  if (opts.q) search.set('q', opts.q)
  const qs = search.toString()
  return apiFetch<ImageSetListResponse>(
    `${ApiPath.imageSets}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}

export function fetchImageSet(
  token: string,
  id: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSet(id), {
    method: 'GET',
    token,
  })
}

export function createImageSet(
  token: string,
  body: CreateImageSetRequest,
  idempotencyKey: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSets, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateImageSet(
  token: string,
  id: string,
  body: UpdateImageSetRequest,
  idempotencyKey: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSet(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteImageSet(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(ApiPath.imageSet(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function registerImageSetScenes(
  token: string,
  setId: string,
  body: RegisterImageSetScenesRequest,
  idempotencyKey: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSetScenes(setId), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateImageSetScene(
  token: string,
  setId: string,
  sceneId: string,
  body: UpdateImageSetSceneRequest,
  idempotencyKey: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSetScene(setId, sceneId), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteImageSetScene(
  token: string,
  setId: string,
  sceneId: string,
  idempotencyKey: string,
): Promise<ImageSetDetail> {
  return apiFetch<ImageSetDetail>(ApiPath.imageSetScene(setId, sceneId), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchImageSetGroups(
  token: string,
): Promise<{ items: ImageSetGroup[] }> {
  return apiFetch<{ items: ImageSetGroup[] }>(ApiPath.imageSetGroups, {
    method: 'GET',
    token,
  })
}

export function createImageSetGroup(
  token: string,
  body: CreateImageSetGroupRequest,
  idempotencyKey: string,
): Promise<ImageSetGroup> {
  return apiFetch<ImageSetGroup>(ApiPath.imageSetGroups, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateImageSetGroup(
  token: string,
  id: string,
  body: UpdateImageSetGroupRequest,
  idempotencyKey: string,
): Promise<ImageSetGroup> {
  return apiFetch<ImageSetGroup>(ApiPath.imageSetGroup(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchDetailTemplateCategories(
  token: string,
): Promise<DetailTemplateCatalog> {
  return apiFetch<DetailTemplateCatalog>(ApiPath.replicateDetailTemplateCategories, {
    token,
  })
}

export function createDetailTemplateCategory(
  token: string,
  name: string,
  idempotencyKey: string,
): Promise<DetailTemplateCategory> {
  return apiFetch<DetailTemplateCategory>(ApiPath.replicateDetailTemplateCategories, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ name }),
  })
}

export function renameDetailTemplateCategory(
  token: string,
  id: string,
  name: string,
  idempotencyKey: string,
): Promise<DetailTemplateCategory> {
  return apiFetch<DetailTemplateCategory>(ApiPath.replicateDetailTemplateCategory(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ name }),
  })
}

export function deleteDetailTemplateCategory(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(ApiPath.replicateDetailTemplateCategory(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchDetailTemplates(
  token: string,
  query?: { q?: string; category?: string; limit?: number; offset?: number },
): Promise<DetailTemplateList> {
  const params = new URLSearchParams()
  const q = query?.q?.trim()
  if (q) params.set('q', q)
  if (query?.category) params.set('category', query.category)
  if (query?.limit) params.set('limit', String(query.limit))
  if (query?.offset) params.set('offset', String(query.offset))
  const qs = params.toString()
  return apiFetch<DetailTemplateList>(
    `${ApiPath.replicateDetailTemplates}${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export function fetchDetailTemplate(
  token: string,
  id: string,
): Promise<DetailTemplateDetail> {
  return apiFetch<DetailTemplateDetail>(ApiPath.replicateDetailTemplate(id), {
    token,
  })
}

export function createDetailTemplateFromUploads(
  token: string,
  body: CreateDetailTemplateFromUploadsRequest,
  idempotencyKey: string,
): Promise<DetailTemplateDetail> {
  return apiFetch<DetailTemplateDetail>(ApiPath.replicateDetailTemplates, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateDetailTemplate(
  token: string,
  id: string,
  body: { name?: string; categoryId?: string | null },
  idempotencyKey: string,
): Promise<DetailTemplateSummary> {
  return apiFetch<DetailTemplateSummary>(ApiPath.replicateDetailTemplate(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteDetailTemplate(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(ApiPath.replicateDetailTemplate(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function deleteImageSetGroup(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(ApiPath.imageSetGroup(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}
