import { displayThumbUrl, type Asset, type Template } from '@vertexidea/shared'

/**
 * Local ref for composer attach strips.
 * `url` = original (jobs / lightbox). `thumbUrl` = WebP preview (chips / hover).
 * See `.agents/standards/MEDIA_THUMBS.md`.
 */

export type MediaRefSource =
  | 'upload'
  | 'asset'
  | 'product'
  | 'template'
  | 'library-model'
  | 'library-garment'
  | 'library-scene'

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
  /** Source length when known (catalog asset or probed file). */
  durationMs?: number | null
  /** Asset-library parent id when source is library-*. */
  libraryModelId?: string | null
  libraryGarmentId?: string | null
  librarySceneId?: string | null
  /** identity | fullbody when the ref came from a model set. */
  librarySlotRole?: string | null
  /** Garment hem note for wardrobe prompts. */
  hemNote?: string | null
  /** Product-library SKU when the ref is a catalog product or linked asset. */
  sku?: string | null
  /** Product-library brand (`products.category`). Assets usually have none. */
  brand?: string | null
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
    durationMs: asset.durationMs ?? null,
    sku: asset.sku ?? null,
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

/** Catalog video template → composer ref (`previewVideoUrl` drives the job). */
export function templateToMediaRef(t: Template): MediaRef | null {
  const url = t.previewVideoUrl?.trim() ?? ''
  if (!url) return null
  const thumb = (t.thumbUrl || url).trim()
  return {
    id: t.id,
    url,
    thumbUrl: thumb,
    objectKey: null,
    thumbObjectKey: null,
    name: t.title,
    kind: 'video',
    source: 'template',
  }
}

/** Chip / wall display URL — prefer web preview. */
export function mediaThumbUrl(ref: MediaRef): string {
  return (
    displayThumbUrl({
      thumbUrl: ref.thumbUrl,
      url: ref.url,
    }) ?? ''
  )
}
