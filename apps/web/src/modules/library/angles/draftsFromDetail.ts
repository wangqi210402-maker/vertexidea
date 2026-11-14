import {
  displayThumbUrl,
  type LibraryGarmentMedia,
  type LibraryModelSlot,
  type LibrarySceneMedia,
} from '@vertexidea/shared'
import {
  MAX_ANGLE_IMAGES,
  MAX_MODEL_ANGLE_IMAGES,
  type AngleImageExisting,
} from './types'

function toExisting(row: {
  id: string
  objectKey: string
  thumbObjectKey?: string | null
  thumbUrl?: string
  imageUrl?: string | null
}): AngleImageExisting {
  const thumb =
    row.thumbObjectKey?.trim() &&
    row.thumbObjectKey.trim() !== row.objectKey
      ? row.thumbObjectKey.trim()
      : null
  return {
    id: row.id,
    objectKey: row.objectKey,
    thumbObjectKey: thumb,
    previewUrl: displayThumbUrl({
      thumbUrl: row.thumbUrl,
      imageUrl: row.imageUrl,
    }),
  }
}

/** One portrait tile per model (prefer identity; legacy fullbody/extra fallback). */
export function draftsFromModelSlots(
  slots: LibraryModelSlot[],
): AngleImageExisting[] {
  const identity = slots.find((s) => s.role === 'identity')
  if (identity) return [toExisting(identity)].slice(0, MAX_MODEL_ANGLE_IMAGES)
  const fullbody = slots.find((s) => s.role === 'fullbody')
  if (fullbody) return [toExisting(fullbody)].slice(0, MAX_MODEL_ANGLE_IMAGES)
  const extra = slots
    .filter((s) => s.role === 'extra')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)[0]
  return extra ? [toExisting(extra)] : []
}

export function draftsFromGarmentMedia(
  media: LibraryGarmentMedia[],
): AngleImageExisting[] {
  const primary = media.find((m) => m.role === 'primary')
  const rest = media
    .filter((m) => m.role !== 'primary')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const out: AngleImageExisting[] = []
  if (primary) out.push(toExisting(primary))
  for (const m of rest) {
    if (out.length >= MAX_ANGLE_IMAGES) break
    out.push(toExisting(m))
  }
  return out.slice(0, MAX_ANGLE_IMAGES)
}

export function draftsFromSceneMedia(
  media: LibrarySceneMedia[],
): AngleImageExisting[] {
  const primary = media.find((m) => m.role === 'primary')
  const rest = media
    .filter((m) => m.role !== 'primary')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const out: AngleImageExisting[] = []
  if (primary) out.push(toExisting(primary))
  for (const m of rest) {
    if (out.length >= MAX_ANGLE_IMAGES) break
    out.push(toExisting(m))
  }
  return out.slice(0, MAX_ANGLE_IMAGES)
}
