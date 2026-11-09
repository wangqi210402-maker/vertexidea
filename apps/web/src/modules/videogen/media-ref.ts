/** Local ref for videogen attach strip — URLs drive jobs; catalog asset ids are audit-only. */

export type MediaRefSource = 'upload' | 'asset' | 'product'

export type MediaRef = {
  id: string
  url: string
  name: string
  kind: 'image' | 'video'
  source: MediaRefSource
}

export function appendUniqueMediaRef(
  list: MediaRef[],
  next: MediaRef,
): MediaRef[] {
  if (list.some((a) => a.id === next.id)) return list
  return [...list, next]
}

/** Catalog asset ids only — product_asset ids must not go on shoeAssetIds etc. */
export function catalogAssetIds(refs: MediaRef[]): string[] {
  return refs
    .filter((r) => r.source === 'upload' || r.source === 'asset')
    .map((r) => r.id)
}

export function mediaUrls(refs: MediaRef[]): string[] {
  return refs.map((r) => r.url.trim()).filter(Boolean)
}
