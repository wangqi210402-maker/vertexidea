import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type CreateRechargeRequest,
  type Page,
  type RechargeOrder,
  type RechargeOrderListFilter,
  type WalletHome,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchWalletHome(token: string): Promise<WalletHome> {
  return apiFetch<WalletHome>(ApiPath.wallet, { method: 'GET', token })
}

export function createRecharge(
  token: string,
  body: CreateRechargeRequest,
  idempotencyKey: string,
): Promise<RechargeOrder> {
  return apiFetch<RechargeOrder>(ApiPath.walletRecharges, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchRecharge(
  token: string,
  orderId: string,
): Promise<RechargeOrder> {
  return apiFetch<RechargeOrder>(ApiPath.walletRecharge(orderId), {
    method: 'GET',
    token,
  })
}

export function cancelRecharge(
  token: string,
  orderId: string,
  idempotencyKey: string,
): Promise<RechargeOrder> {
  return apiFetch<RechargeOrder>(ApiPath.walletRechargeCancel(orderId), {
    method: 'POST',
    token,
    idempotencyKey,
  })
}

export function fetchRechargeOrders(
  token: string,
  query: { page?: number; pageSize?: number; filter?: RechargeOrderListFilter },
): Promise<Page<RechargeOrder>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.pageSize) params.set('pageSize', String(query.pageSize))
  if (query.filter && query.filter !== 'all') params.set('filter', query.filter)
  const qs = params.toString()
  return apiFetch<Page<RechargeOrder>>(
    qs ? `${ApiPath.walletRecharges}?${qs}` : ApiPath.walletRecharges,
    { method: 'GET', token },
  )
}
