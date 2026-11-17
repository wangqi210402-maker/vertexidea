/**
 * Catalog bytes live under `aicgy/image/`. Tenant bytes live under
 * `{orgId}/{projectId}/…`. Both are private TOS objects. The browser pins the
 * signed URL by object key so a list refetch does not change `<img src>`
 * while that signature is still fresh.
 */

export const CATALOG_IMAGE_KEY_PREFIX = 'aicgy/image/'

export function isCatalogImageKey(key: string | null | undefined): boolean {
  const trimmed = typeof key === 'string' ? key.trim() : ''
  return trimmed.startsWith(CATALOG_IMAGE_KEY_PREFIX)
}

/** Object key for `SignedMediaImg`. Empty input is not pinned. */
export function signedMediaPinKey(
  key: string | null | undefined,
): string | null {
  const trimmed = typeof key === 'string' ? key.trim() : ''
  if (!trimmed) return null
  return trimmed
}

const PIN_PATH_MARKERS = ['aicgy/image/', 'templates/video/'] as const

/**
 * Stable pin key from a media URL path. The signature query is ignored, so a
 * later window still reuses the cached bytes until the pinned URL is near expiry.
 */
export function mediaObjectPinKey(
  url: string | null | undefined,
): string | null {
  const raw = typeof url === 'string' ? url.trim() : ''
  if (!raw) return null
  let pathname = raw
  try {
    pathname = new URL(raw).pathname
  } catch {
    pathname = raw.split('?')[0] ?? raw
  }
  let decoded = pathname
  try {
    decoded = pathname
      .split('/')
      .filter((seg) => seg.length > 0)
      .map((seg) => decodeURIComponent(seg))
      .join('/')
  } catch {
    return null
  }
  for (const marker of PIN_PATH_MARKERS) {
    const at = decoded.indexOf(marker)
    if (at >= 0) return decoded.slice(at)
  }
  return null
}
