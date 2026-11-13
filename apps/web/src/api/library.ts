import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type CreateLibraryCategoryRequest,
  type CreateLibraryGarmentRequest,
  type CreateLibraryModelRequest,
  type CreateLibrarySceneRequest,
  type LibraryCategory,
  type LibraryCategoryKind,
  type LibraryCategoryListResponse,
  type LibraryGarmentDetail,
  type LibraryGarmentListResponse,
  type LibraryListQuery,
  type LibraryModelDetail,
  type LibraryModelListResponse,
  type LibrarySceneDetail,
  type LibrarySceneListResponse,
  type RegisterLibraryGarmentMediaListRequest,
  type RegisterLibraryModelSlotsRequest,
  type RegisterLibrarySceneMediaListRequest,
  type UpdateLibraryCategoryRequest,
  type UpdateLibraryGarmentRequest,
  type UpdateLibraryModelRequest,
  type UpdateLibrarySceneRequest,
} from '@vertexidea/shared'
import { apiFetch } from './client'

function withLibraryQuery(path: string, opts: LibraryListQuery = {}) {
  const search = new URLSearchParams()
  if (opts.q) search.set('q', opts.q)
  if (opts.ready === true) search.set('ready', 'true')
  if (opts.ready === false) search.set('ready', 'false')
  if (opts.categoryId) search.set('categoryId', opts.categoryId)
  if (opts.uncategorized) search.set('uncategorized', 'true')
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  const qs = search.toString()
  return `${path}${qs ? `?${qs}` : ''}`
}

export function fetchLibraryCategories(
  token: string,
  kind: LibraryCategoryKind,
): Promise<LibraryCategoryListResponse> {
  const search = new URLSearchParams({ kind })
  return apiFetch<LibraryCategoryListResponse>(
    `${ApiPath.libraryCategories}?${search.toString()}`,
    { method: 'GET', token },
  )
}

export function createLibraryCategory(
  token: string,
  body: CreateLibraryCategoryRequest,
  idempotencyKey: string,
): Promise<LibraryCategory> {
  return apiFetch<LibraryCategory>(ApiPath.libraryCategories, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateLibraryCategory(
  token: string,
  id: string,
  body: UpdateLibraryCategoryRequest,
  idempotencyKey: string,
): Promise<LibraryCategory> {
  return apiFetch<LibraryCategory>(ApiPath.libraryCategory(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteLibraryCategory(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ deleted: string }> {
  return apiFetch<{ deleted: string }>(ApiPath.libraryCategory(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function fetchLibraryModels(
  token: string,
  opts: LibraryListQuery = {},
): Promise<LibraryModelListResponse> {
  return apiFetch<LibraryModelListResponse>(
    withLibraryQuery(ApiPath.libraryModels, opts),
    { method: 'GET', token },
  )
}

export function fetchLibraryModel(
  token: string,
  id: string,
): Promise<LibraryModelDetail> {
  return apiFetch<LibraryModelDetail>(ApiPath.libraryModel(id), {
    method: 'GET',
    token,
  })
}

export function createLibraryModel(
  token: string,
  body: CreateLibraryModelRequest,
  idempotencyKey: string,
): Promise<LibraryModelDetail> {
  return apiFetch<LibraryModelDetail>(ApiPath.libraryModels, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateLibraryModel(
  token: string,
  id: string,
  body: UpdateLibraryModelRequest,
  idempotencyKey: string,
): Promise<LibraryModelDetail> {
  return apiFetch<LibraryModelDetail>(ApiPath.libraryModel(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteLibraryModel(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ deleted: string }> {
  return apiFetch<{ deleted: string }>(ApiPath.libraryModel(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function putLibraryModelSlots(
  token: string,
  id: string,
  body: RegisterLibraryModelSlotsRequest,
  idempotencyKey: string,
): Promise<LibraryModelDetail> {
  return apiFetch<LibraryModelDetail>(ApiPath.libraryModelSlots(id), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchLibraryGarments(
  token: string,
  opts: LibraryListQuery = {},
): Promise<LibraryGarmentListResponse> {
  return apiFetch<LibraryGarmentListResponse>(
    withLibraryQuery(ApiPath.libraryGarments, opts),
    { method: 'GET', token },
  )
}

export function fetchLibraryGarment(
  token: string,
  id: string,
): Promise<LibraryGarmentDetail> {
  return apiFetch<LibraryGarmentDetail>(ApiPath.libraryGarment(id), {
    method: 'GET',
    token,
  })
}

export function createLibraryGarment(
  token: string,
  body: CreateLibraryGarmentRequest,
  idempotencyKey: string,
): Promise<LibraryGarmentDetail> {
  return apiFetch<LibraryGarmentDetail>(ApiPath.libraryGarments, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateLibraryGarment(
  token: string,
  id: string,
  body: UpdateLibraryGarmentRequest,
  idempotencyKey: string,
): Promise<LibraryGarmentDetail> {
  return apiFetch<LibraryGarmentDetail>(ApiPath.libraryGarment(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteLibraryGarment(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ deleted: string }> {
  return apiFetch<{ deleted: string }>(ApiPath.libraryGarment(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function putLibraryGarmentMedia(
  token: string,
  id: string,
  body: RegisterLibraryGarmentMediaListRequest,
  idempotencyKey: string,
): Promise<LibraryGarmentDetail> {
  return apiFetch<LibraryGarmentDetail>(ApiPath.libraryGarmentMedia(id), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchLibraryScenes(
  token: string,
  opts: LibraryListQuery = {},
): Promise<LibrarySceneListResponse> {
  return apiFetch<LibrarySceneListResponse>(
    withLibraryQuery(ApiPath.libraryScenes, opts),
    { method: 'GET', token },
  )
}

export function fetchLibraryScene(
  token: string,
  id: string,
): Promise<LibrarySceneDetail> {
  return apiFetch<LibrarySceneDetail>(ApiPath.libraryScene(id), {
    method: 'GET',
    token,
  })
}

export function createLibraryScene(
  token: string,
  body: CreateLibrarySceneRequest,
  idempotencyKey: string,
): Promise<LibrarySceneDetail> {
  return apiFetch<LibrarySceneDetail>(ApiPath.libraryScenes, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function updateLibraryScene(
  token: string,
  id: string,
  body: UpdateLibrarySceneRequest,
  idempotencyKey: string,
): Promise<LibrarySceneDetail> {
  return apiFetch<LibrarySceneDetail>(ApiPath.libraryScene(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteLibraryScene(
  token: string,
  id: string,
  idempotencyKey: string,
): Promise<{ deleted: string }> {
  return apiFetch<{ deleted: string }>(ApiPath.libraryScene(id), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

export function putLibrarySceneMedia(
  token: string,
  id: string,
  body: RegisterLibrarySceneMediaListRequest,
  idempotencyKey: string,
): Promise<LibrarySceneDetail> {
  return apiFetch<LibrarySceneDetail>(ApiPath.librarySceneMedia(id), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
