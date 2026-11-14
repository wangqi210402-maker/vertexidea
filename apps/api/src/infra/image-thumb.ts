import sharp from 'sharp'
import {
  MEDIA_THUMB_MAX_EDGE,
  MEDIA_THUMB_QUALITY,
  thumbObjectKeyFor,
} from '@vertexidea/shared'
import type { ObjectStorePort } from './object-store.js'

/**
 * Read original from object store, write `.thumb.webp` sibling.
 * Returns thumb key or null on failure / non-image.
 */
export async function ensureObjectThumb(
  objects: ObjectStorePort,
  originalKey: string,
  opts: { maxEdge?: number; quality?: number } = {},
): Promise<string | null> {
  const key = originalKey.trim()
  if (!key || /\.thumb\.(webp|jpe?g)$/i.test(key)) return null
  if (!/\.(jpe?g|png|webp|gif)$/i.test(key)) return null

  const maxEdge = opts.maxEdge ?? MEDIA_THUMB_MAX_EDGE
  const quality = Math.round((opts.quality ?? MEDIA_THUMB_QUALITY) * 100)
  const thumbKey = thumbObjectKeyFor(key, 'webp')
  if (!thumbKey || thumbKey === key) return null

  try {
    const obj = await objects.getObject(key)
    const body = await sharp(obj.body)
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer()
    await objects.put({
      key: thumbKey,
      body,
      contentType: 'image/webp',
    })
    return thumbKey
  } catch {
    return null
  }
}

/**
 * Authority for still-image dual keys at register/ingest.
 * Keep a distinct client thumb when present; otherwise ensure `.thumb.webp`.
 * Never returns the original key as a fake thumb.
 * Contract: `.agents/standards/MEDIA_THUMBS.md`.
 */
export async function resolveStillImageThumb(
  objects: ObjectStorePort,
  objectKey: string,
  thumbObjectKey?: string | null,
  opts?: { maxEdge?: number; quality?: number },
): Promise<string | null> {
  const original = objectKey.trim()
  if (!original) return null
  const claimed = thumbObjectKey?.trim() || ''
  if (claimed && claimed !== original) return claimed
  return ensureObjectThumb(objects, original, opts)
}
