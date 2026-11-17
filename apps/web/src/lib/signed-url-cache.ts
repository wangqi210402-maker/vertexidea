/**
 * Pin a tenant signed GET URL per objectKey until near expiry so a list
 * refetch does not change `<img src>`. The pin lives in memory and in
 * localStorage, so a reload keeps it until the signature is about to expire.
 *
 * Catalog images (`aicgy/image/`) are not pinned: their URL does not rotate.
 * Callers omit the object key for those.
 *
 * Default TTL matches apps/api SIGNED_URL_TTL_SEC (900). Prefer parsing
 * X-Amz-Date + X-Amz-Expires from the URL when present.
 */

const DEFAULT_TTL_SEC = 900
/** Refresh before the signature actually expires. */
const SKEW_MS = 60_000
const STORAGE_KEY = 'vi.signed-url.v1'

type CacheEntry = {
  url: string
  expiresAtMs: number
}

const cache = new Map<string, CacheEntry>()
let hydrated = false

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function hydrate(nowMs: number): void {
  if (hydrated) return
  hydrated = true
  const store = browserStorage()
  if (!store) return
  let raw: string | null = null
  try {
    raw = store.getItem(STORAGE_KEY)
  } catch {
    return
  }
  if (!raw) return
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return
  }
  if (!parsed || typeof parsed !== 'object') return
  for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue
    const url = (entry as { url?: unknown }).url
    const expiresAtMs = (entry as { expiresAtMs?: unknown }).expiresAtMs
    if (typeof url !== 'string' || typeof expiresAtMs !== 'number') continue
    if (expiresAtMs - SKEW_MS <= nowMs) continue
    if (!cache.has(key)) cache.set(key, { url, expiresAtMs })
  }
}

function persist(nowMs: number): void {
  const store = browserStorage()
  if (!store) return
  const out: Record<string, CacheEntry> = {}
  for (const [key, entry] of cache) {
    if (entry.expiresAtMs - SKEW_MS > nowMs) out[key] = entry
  }
  try {
    if (Object.keys(out).length === 0) store.removeItem(STORAGE_KEY)
    else store.setItem(STORAGE_KEY, JSON.stringify(out))
  } catch {
    /* quota or private mode */
  }
}

/** @internal test helper */
export function clearSignedUrlCache(): void {
  cache.clear()
  hydrated = false
  try {
    browserStorage()?.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

/** @internal Drop memory so the next resolve reloads localStorage. */
export function reloadSignedUrlCache(): void {
  cache.clear()
  hydrated = false
}

/** Drop a pinned URL after a failed or stalled fetch so the next resolve can use a newer signature. */
export function forgetSignedMediaUrl(
  objectKey: string | null | undefined,
): void {
  const key = typeof objectKey === 'string' ? objectKey.trim() : ''
  if (!key) return
  hydrate(Date.now())
  cache.delete(key)
  persist(Date.now())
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

  hydrate(nowMs)

  const hit = cache.get(key)
  if (hit && hit.expiresAtMs - SKEW_MS > nowMs) {
    return hit.url
  }

  const expiresAtMs =
    parseSignedUrlExpiryMs(url) ?? nowMs + DEFAULT_TTL_SEC * 1000
  cache.set(key, { url, expiresAtMs })
  persist(nowMs)
  return url
}
