/**
 * Still-image dual-key contract (shared helpers — thin client, no secrets).
 *
 * Full product rule: `.agents/standards/MEDIA_THUMBS.md`.
 *
 * Displayable media requires object-store bytes plus DB `objectKey` /
 * `thumbObjectKey`. The API signs URLs on read; web only renders signed DTO
 * fields (`thumbUrl` / `url` / `imageUrl` / `coverUrl` / `coverFullUrl`) —
 * never invents paths.
 *
 * Pickers (callers must not invent URLs; must not read upstream
 * `meta.sourceUrl` for product preview):
 * - `displayThumbUrl` — only grid / chip / list / ordinary / hover preview
 * - `displayFullUrl` — only lightbox / download / job-input picker
 *
 * Local `blob:` drafts are upload-dialog only; never result lists or grids.
 *
 * Dual-key still-image convention: original object + web preview
 * (`.thumb.webp`). Compact UI uses thumb; lightbox / download / jobs use
 * original.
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

/** Prefer preview URL for grids / chips / ordinary preview. Never invents a URL. */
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

/**
 * Prefer original for lightbox / download / job input.
 * `coverFullUrl` is the library/product cover original when distinct from
 * `coverUrl` (thumb). Never invents a URL.
 */
export function displayFullUrl(opts: {
  imageUrl?: string | null
  url?: string | null
  coverFullUrl?: string | null
  thumbUrl?: string | null
  coverUrl?: string | null
}): string | null {
  for (const raw of [
    opts.imageUrl,
    opts.url,
    opts.coverFullUrl,
    opts.thumbUrl,
    opts.coverUrl,
  ]) {
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (s) return s
  }
  return null
}
