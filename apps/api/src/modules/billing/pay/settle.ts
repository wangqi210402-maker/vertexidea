import type { ChannelSnapshot } from './types.js'

/** Keep querying after the QR expires when the provider result is still unknown. */
export const PAY_SETTLE_GRACE_MS = 2 * 60 * 60 * 1000

export type OpenOrderQuery = 'failed' | 'skipped' | ChannelSnapshot

export type OpenOrderAction =
  | { type: 'credit' }
  | { type: 'mark'; status: 'scanned' | 'closed' | 'failed'; reason?: string }
  | { type: 'hold' }
  | { type: 'expire'; closeProvider: boolean }

/**
 * Decide what an open order should do after one provider query.
 * A paid snapshot always credits. An unknown result is not closed, so a
 * captured payment can still be verified on the next poll or callback.
 */
export function openOrderAction(input: {
  now: number
  expiresAt: number
  gatewayAvailable: boolean
  query: OpenOrderQuery
}): OpenOrderAction {
  const expired = input.now >= input.expiresAt
  const withinGrace = input.now < input.expiresAt + PAY_SETTLE_GRACE_MS
  const query = input.query

  if (query !== 'failed' && query !== 'skipped') {
    if (query.state === 'paid') return { type: 'credit' }
    if (query.state === 'scanned') {
      if (withinGrace) return { type: 'mark', status: 'scanned' }
      return { type: 'expire', closeProvider: false }
    }
    if (!expired && query.state === 'closed') return { type: 'mark', status: 'closed' }
    if (!expired && query.state === 'failed') {
      return { type: 'mark', status: 'failed', reason: query.reason }
    }
    if (!expired) return { type: 'hold' }
    const closeProvider =
      input.gatewayAvailable &&
      (query.state === 'pending' || query.state === 'not_found' || query.state === 'closed')
    return { type: 'expire', closeProvider }
  }

  if (!expired) return { type: 'hold' }
  if (query === 'failed' && withinGrace) return { type: 'hold' }
  return { type: 'expire', closeProvider: false }
}
