/**
 * Session memo: reuse a signed GET URL per objectKey until near expiry so the
 * browser HTTP cache key stays stable across list/detail refreshes.
 *
 * Default TTL matches apps/api SIGNED_URL_TTL_SEC (900). Prefer parsing
 * X-Amz-Date + X-Amz-Expires from the URL when present.
 */

const DEFAULT_TTL_SEC = 900
/** Refresh before the signature actually expires. */
const SKEW_MS = 60_000

type CacheEntry = {
  url: string
  expiresAtMs: number
}

const cache = new Map<string, CacheEntry>()

/** @internal test helper */
export function clearSignedUrlCache(): void {
  cache.clear()
}

/** @internal test helper */
export function signedUrlCacheSize(): number {
  return cache.size
}

export function parseSignedUrlExpiryMs(url: string): number | null {
  try {
    const u = new URL(url)
    const expires =
      u.searchParams.get('X-Amz-Expires') ??
      u.searchParams.get('X-Tos-Expires')
    const date =
      u.searchParams.get('X-Amz-Date') ?? u.searchParams.get('X-Tos-Date')
    if (!expires || !date) return null
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(date)
    if (!m) return null
    const startMs = Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6]),
    )
    const ttlSec = Number(expires)
    if (!Number.isFinite(ttlSec) || ttlSec <= 0) return null
    return startMs + ttlSec * 1000
  } catch {
    return null
  }
}

/** True when the signed URL is still usable (with SKEW_MS headroom). */
export function isSignedUrlFresh(
  url: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) return false
  if (raw.startsWith('data:') || raw.startsWith('blob:')) return true
  const expiresAtMs = parseSignedUrlExpiryMs(raw)
  if (expiresAtMs == null) return true
  return expiresAtMs - SKEW_MS > nowMs
}

/**
 * Return a display URL for `<img src>`. When `objectKey` is set, reuse the
 * previously seen signed URL until near its expiry; otherwise use `freshUrl`.
 */
export function resolveSignedMediaUrl(
  objectKey: string | null | undefined,
  freshUrl: string | null | undefined,
  nowMs: number = Date.now(),
): string | null {
  const url = typeof freshUrl === 'string' ? freshUrl.trim() : ''
  if (!url) return null

  const key = typeof objectKey === 'string' ? objectKey.trim() : ''
  if (!key) return url
  if (url.startsWith('data:')) return url

  const hit = cache.get(key)
  if (hit && hit.expiresAtMs - SKEW_MS > nowMs) {
    return hit.url
  }

  const expiresAtMs =
    parseSignedUrlExpiryMs(url) ?? nowMs + DEFAULT_TTL_SEC * 1000
  cache.set(key, { url, expiresAtMs })
  return url
}
