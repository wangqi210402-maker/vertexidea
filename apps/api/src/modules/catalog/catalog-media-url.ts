import { isCatalogImageKey } from '@vertexidea/shared'

/** SigV4 ceiling. Signing time is floored to this window so every process emits one URL. */
export const CATALOG_SIGN_WINDOW_SEC = 7 * 24 * 60 * 60

/** Matches the windowed signature lifetime. Constant so it does not change the URL. */
export const CATALOG_SIGNED_CACHE_CONTROL = `private, max-age=${CATALOG_SIGN_WINDOW_SEC}`

export function normalizeCatalogPublicBase(
  raw: string | null | undefined,
): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null
  return trimmed.replace(/\/+$/, '')
}

/**
 * Public catalog URL only when anonymous GET is explicitly enabled.
 * A configured base is not permission to drop the signature. Unset stays signed.
 */
export function resolveCatalogPublicBase(input: {
  templateMediaPublicBase?: string | null
  catalogMediaPublic?: boolean
}): string | null {
  if (input.catalogMediaPublic !== true) return null
  return normalizeCatalogPublicBase(input.templateMediaPublicBase)
}

/**
 * Logical object key for an unsigned URL stored under the media base.
 * Already-signed URLs and anything outside that base are left alone.
 */
export function unsignedObjectKeyFromMediaUrl(
  publicBase: string | null | undefined,
  url: string | null | undefined,
): string | null {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw || raw.startsWith('/') || raw.startsWith('data:') || raw.startsWith('blob:')) {
    return null
  }
  const base = normalizeCatalogPublicBase(publicBase)
  if (!base) return null
  let parsed: URL
  let baseUrl: URL
  try {
    parsed = new URL(raw)
    baseUrl = new URL(base.endsWith('/') ? base : `${base}/`)
  } catch {
    return null
  }
  if (
    parsed.searchParams.has('X-Amz-Signature') ||
    parsed.searchParams.has('X-Tos-Signature')
  ) {
    return null
  }
  if (parsed.origin !== baseUrl.origin) return null
  const segments = (path: string) =>
    path
      .split('/')
      .filter((seg) => seg.length > 0)
      .map((seg) => decodeURIComponent(seg))
  const basePath = segments(baseUrl.pathname).join('/')
  const fullPath = segments(parsed.pathname).join('/')
  let key: string
  if (!basePath) {
    key = fullPath
  } else if (fullPath.startsWith(`${basePath}/`)) {
    key = fullPath.slice(basePath.length + 1)
  } else {
    return null
  }
  if (!key || key.includes('..')) return null
  return key
}

/** `{publicBase}/{objectKey}` with encoded segments and no query string. */
export function catalogPublicUrl(publicBase: string, objectKey: string): string {
  if (!isCatalogImageKey(objectKey)) {
    throw new Error('catalog public URL requires an aicgy/image key')
  }
  const root = publicBase.replace(/\/+$/, '')
  const path = objectKey
    .split('/')
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  return `${root}/${path}`
}

export function catalogSignWindow(nowMs = Date.now()): {
  signingDate: Date
  expiresInSec: number
} {
  const windowMs = CATALOG_SIGN_WINDOW_SEC * 1000
  const start = Math.floor(nowMs / windowMs) * windowMs
  return {
    signingDate: new Date(start),
    expiresInSec: CATALOG_SIGN_WINDOW_SEC,
  }
}
