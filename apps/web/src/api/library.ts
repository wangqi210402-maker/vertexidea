import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type CreateLibraryGarmentRequest,
  type CreateLibraryModelRequest,
  type LibraryGarmentDetail,
  type LibraryGarmentListResponse,
  type LibraryListQuery,
  type LibraryModelDetail,
  type LibraryModelListResponse,
  type RegisterLibraryGarmentMediaListRequest,
  type RegisterLibraryModelSlotsRequest,
  type UpdateLibraryGarmentRequest,
  type UpdateLibraryModelRequest,
} from '@vertexidea/shared'
import { apiFetch } from './client'

function withLibraryQuery(path: string, opts: LibraryListQuery = {}) {
  const search = new URLSearchParams()
  if (opts.q) search.set('q', opts.q)
  if (opts.ready === true) search.set('ready', 'true')
  if (opts.ready === false) search.set('ready', 'false')
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  const qs = search.toString()
  return `${path}${qs ? `?${qs}` : ''}`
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
