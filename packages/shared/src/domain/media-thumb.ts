/**
 * Dual-key still-image convention: original object + web preview (.thumb.webp).
 * Grids / chips use thumb; lightbox / download / job input use original.
 */

export const MEDIA_THUMB_MAX_EDGE = 512 as const
export const MEDIA_THUMB_QUALITY = 0.82 as const

/** Derive sibling preview key: `…/id.jpg` → `…/id.thumb.webp`. */
export function thumbObjectKeyFor(
  originalKey: string,
  ext: 'webp' | 'jpg' = 'webp',
): string {
  const key = originalKey.trim()
  if (!key) return ''
  if (/\.thumb\.(webp|jpe?g)$/i.test(key)) return key
  const withoutExt = key.replace(/\.[^.]+$/, '')
  return `${withoutExt}.thumb.${ext}`
}

/** Prefer preview URL for grids; fall back to full. */
export function displayThumbUrl(opts: {
  thumbUrl?: string | null
  url?: string | null
  imageUrl?: string | null
  coverUrl?: string | null
}): string | null {
  for (const raw of [
    opts.thumbUrl,
    opts.coverUrl,
    opts.url,
    opts.imageUrl,
  ]) {
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (s) return s
  }
  return null
}

/** Prefer original for lightbox / job input. */
export function displayFullUrl(opts: {
  imageUrl?: string | null
  url?: string | null
  thumbUrl?: string | null
}): string | null {
  for (const raw of [opts.imageUrl, opts.url, opts.thumbUrl]) {
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (s) return s
  }
  return null
}
