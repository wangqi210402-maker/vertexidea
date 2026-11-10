import type { Asset } from '@vertexidea/shared'

/** Local ref for composer attach strips — URLs drive jobs; catalog ids are audit-only. */

export type MediaRefSource = 'upload' | 'asset' | 'product'

export type MediaRef = {
  id: string
  /** Original signed URL — job input / lightbox. */
  url: string
  /** Web preview for chips / grids; falls back to `url`. */
  thumbUrl?: string | null
  objectKey?: string | null
  thumbObjectKey?: string | null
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

export function assetToMediaRef(
  asset: Asset,
  source: 'upload' | 'asset',
): MediaRef {
  return {
    id: asset.id,
    url: asset.url,
    thumbUrl: asset.thumbUrl || asset.url,
    objectKey: asset.objectKey ?? null,
    thumbObjectKey: asset.thumbObjectKey ?? null,
    name: asset.name,
    kind: asset.kind === 'video' ? 'video' : 'image',
    source,
  }
}

/** Template / product-set scene → composer ref (jobs use URLs). */
export function sceneToMediaRef(input: {
  id: string
  name: string
  url: string
  thumbUrl?: string | null
  objectKey?: string | null
}): MediaRef | null {
  const url = input.url.trim()
  if (!url) return null
  const thumb = (input.thumbUrl || url).trim()
  return {
    id: input.id,
    url,
    thumbUrl: thumb,
    objectKey: input.objectKey ?? null,
    thumbObjectKey: null,
    name: input.name,
    kind: 'image',
    source: 'asset',
  }
}

/** Chip / wall display URL — prefer web preview. */
export function mediaThumbUrl(ref: MediaRef): string {
  return (ref.thumbUrl || ref.url).trim()
}
