/**
 * Public catalog bytes live under `aicgy/image/`.
 * Their display URL does not rotate, so the browser pin must not keep a key for them.
 * Tenant objects (`{orgId}/{projectId}/…`) stay on short signatures and may be pinned.
 */

export const CATALOG_IMAGE_KEY_PREFIX = 'aicgy/image/'

export function isCatalogImageKey(key: string | null | undefined): boolean {
  const trimmed = typeof key === 'string' ? key.trim() : ''
  return trimmed.startsWith(CATALOG_IMAGE_KEY_PREFIX)
}

/**
 * Object key for `SignedMediaImg`. Catalog keys are omitted so a refetch cannot
 * replace a stable URL with a pinned signature.
 */
export function signedMediaPinKey(
  key: string | null | undefined,
): string | null {
  const trimmed = typeof key === 'string' ? key.trim() : ''
  if (!trimmed || isCatalogImageKey(trimmed)) return null
  return trimmed
}
