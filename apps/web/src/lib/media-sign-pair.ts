/**
 * Atomic signed media pairs keyed by objectKey.
 * Compact UI and lightbox must read the same generation — never mix a fresh
 * thumb with a stale original from job.input.
 *
 * Authority: POST /api/v0/media/sign-gets. See MEDIA_THUMBS.md.
 */

import {
  signMediaGets,
  type MediaSignGetItem,
} from '../api/media'
import {
  isSignedUrlFresh,
  parseSignedUrlExpiryMs,
} from './signed-url-cache'

const DEFAULT_TTL_SEC = 900
const SKEW_MS = 60_000

export type MediaSignPair = {
  objectKey: string
  /** Original (lightbox / play / download). */
  url: string
  /** Sibling `.thumb.webp` when present. */
  thumbUrl: string | null
  expiresAtMs: number
}

export type SignMediaGetsFn = (
  token: string,
  objectKeys: string[],
) => Promise<{ items: MediaSignGetItem[] }>

const pairCache = new Map<string, MediaSignPair>()

/** @internal test helper */
export function clearMediaSignPairCache(): void {
  pairCache.clear()
}

/** @internal test helper */
export function mediaSignPairCacheSize(): number {
  return pairCache.size
}

export function getMediaPair(
  objectKey: string | null | undefined,
  nowMs: number = Date.now(),
): MediaSignPair | null {
  const key = typeof objectKey === 'string' ? objectKey.trim() : ''
  if (!key) return null
  const hit = pairCache.get(key)
  if (!hit) return null
  if (!pairStillFresh(hit, nowMs)) return null
  return hit
}

function pairStillFresh(pair: MediaSignPair, nowMs: number): boolean {
  if (pair.expiresAtMs - SKEW_MS <= nowMs) return false
  if (!isSignedUrlFresh(pair.url, nowMs)) return false
  return true
}

function expiresAtFromUrl(url: string, nowMs: number): number {
  return parseSignedUrlExpiryMs(url) ?? nowMs + DEFAULT_TTL_SEC * 1000
}

function putPair(
  objectKey: string,
  url: string,
  thumbUrl: string | null,
  nowMs: number,
): MediaSignPair {
  const pair: MediaSignPair = {
    objectKey,
    url,
    thumbUrl: thumbUrl?.trim() || null,
    expiresAtMs: expiresAtFromUrl(url, nowMs),
  }
  pairCache.set(objectKey, pair)
  return pair
}

/**
 * Ensure fresh signed pairs for the given object keys.
 * Missing / near-expiry keys are batch re-signed; others reuse cache.
 * Returns a map of objectKey → pair for keys that resolved.
 */
export async function ensureMediaSignPairs(
  token: string,
  objectKeys: string[],
  nowMs: number = Date.now(),
  sign: SignMediaGetsFn = signMediaGets,
): Promise<Map<string, MediaSignPair>> {
  const unique = [
    ...new Set(
      objectKeys
        .map((k) => (typeof k === 'string' ? k.trim() : ''))
        .filter(Boolean),
    ),
  ]

  const out = new Map<string, MediaSignPair>()
  const need: string[] = []

  for (const key of unique) {
    const hit = pairCache.get(key)
    // Fresh url with null thumb may be a pre-poster-fix cache; re-sign so
    // pack covers / late dual-key posters can self-heal without waiting TTL.
    if (hit && pairStillFresh(hit, nowMs) && hit.thumbUrl) {
      out.set(key, hit)
    } else {
      need.push(key)
    }
  }

  if (need.length === 0) return out

  for (let i = 0; i < need.length; i += 40) {
    const chunk = need.slice(i, i + 40)
    const signed = await sign(token, chunk)
    for (const item of signed.items) {
      const key = item.objectKey?.trim()
      const url = item.url?.trim()
      if (!key || !url) continue
      const pair = putPair(key, url, item.thumbUrl ?? null, nowMs)
      out.set(key, pair)
    }
  }

  return out
}

export type EnsureUntilThumbOpts = {
  /** Total sign attempts including the first (default 4). */
  attempts?: number
  /** Delay before attempt 2..N (default 400, 800, 1600). */
  delaysMs?: number[]
  nowMs?: number
  sign?: SignMediaGetsFn
}

/**
 * A11: re-sign until each key has a thumbUrl or attempts are exhausted.
 * Used when API enqueued async `.thumb.webp` ensure and first sign returned null.
 */
export async function ensureMediaSignPairsUntilThumb(
  token: string,
  objectKeys: string[],
  opts: EnsureUntilThumbOpts = {},
): Promise<Map<string, MediaSignPair>> {
  const attempts = Math.max(1, opts.attempts ?? 4)
  const delays = opts.delaysMs ?? [400, 800, 1600]
  const sign = opts.sign ?? signMediaGets
  let nowMs = opts.nowMs ?? Date.now()

  let out = await ensureMediaSignPairs(token, objectKeys, nowMs, sign)

  for (let i = 1; i < attempts; i++) {
    const missing = [
      ...new Set(
        objectKeys
          .map((k) => (typeof k === 'string' ? k.trim() : ''))
          .filter((k) => k && !out.get(k)?.thumbUrl),
      ),
    ]
    if (missing.length === 0) break
    const delay = delays[Math.min(i - 1, delays.length - 1)] ?? 400
    await new Promise((r) => setTimeout(r, delay))
    nowMs = Date.now()
    const more = await ensureMediaSignPairs(token, missing, nowMs, sign)
    for (const [k, v] of more) out.set(k, v)
  }

  return out
}
