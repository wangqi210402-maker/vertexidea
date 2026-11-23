import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type MyReferral,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchMyReferral(
  token: string,
  query: { ledgerPage?: number; inviteePage?: number; q?: string } = {},
): Promise<MyReferral> {
  const search = new URLSearchParams()
  if (query.ledgerPage && query.ledgerPage > 1) {
    search.set('page', String(query.ledgerPage))
  }
  if (query.inviteePage && query.inviteePage > 1) {
    search.set('inviteePage', String(query.inviteePage))
  }
  if (query.q) search.set('q', query.q)
  const qs = search.toString()
  return apiFetch<MyReferral>(
    `${ApiPath.meReferral}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}
