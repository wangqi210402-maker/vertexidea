import {
  ApiPath,
  type CatalogModel,
  type ModelModality,
} from '@vertexidea/shared'
import { apiFetch } from './client'

/** Product model picker — server returns only routable rows. */
export function fetchCatalogModels(
  token: string,
  modality?: ModelModality,
): Promise<{ items: CatalogModel[] }> {
  const qs = modality ? `?modality=${encodeURIComponent(modality)}` : ''
  return apiFetch<{ items: CatalogModel[] }>(`${ApiPath.catalogModels}${qs}`, {
    method: 'GET',
    token,
  })
}
