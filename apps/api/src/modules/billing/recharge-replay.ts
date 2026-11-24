import { isRechargeOrderId, type RechargeOrderStatus } from '@vertexidea/shared'

/** Order id stored on a successful create response, if the body is one. */
export function replayedRechargeId(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const data = (body as { data?: unknown }).data
  if (!data || typeof data !== 'object') return null
  const id = (data as { id?: unknown }).id
  return typeof id === 'string' && isRechargeOrderId(id) ? id : null
}

/** A create key may be replayed only while that order can still be paid. */
export function rechargeAttemptIsOpen(status: RechargeOrderStatus): boolean {
  return status === 'pending' || status === 'scanned'
}
