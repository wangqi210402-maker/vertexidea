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
 * Public catalog URL when anonymous GET works.
 * `CATALOG_MEDIA_PUBLIC=false` forces the windowed signature even if a base is set.
 */
export function resolveCatalogPublicBase(input: {
  templateMediaPublicBase?: string | null
  catalogMediaPublic?: boolean
}): string | null {
  if (input.catalogMediaPublic === false) return null
  return normalizeCatalogPublicBase(input.templateMediaPublicBase)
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
