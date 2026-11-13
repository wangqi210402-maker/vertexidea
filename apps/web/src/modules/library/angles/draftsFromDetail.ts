import type {
  LibraryGarmentMedia,
  LibraryModelSlot,
  LibrarySceneMedia,
} from '@vertexidea/shared'
import { MAX_ANGLE_IMAGES, type AngleImageExisting } from './types'

function toExisting(row: {
  id: string
  objectKey: string
  thumbUrl?: string
  imageUrl?: string | null
}): AngleImageExisting {
  return {
    id: row.id,
    objectKey: row.objectKey,
    previewUrl: row.thumbUrl || row.imageUrl || null,
  }
}

/** Collapse dual-written identity/fullbody (same key) into one angle tile. */
export function draftsFromModelSlots(
  slots: LibraryModelSlot[],
): AngleImageExisting[] {
  const identity = slots.find((s) => s.role === 'identity')
  const fullbody = slots.find((s) => s.role === 'fullbody')
  const extras = slots
    .filter((s) => s.role === 'extra')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)

  const out: AngleImageExisting[] = []
  if (
    identity &&
    fullbody &&
    identity.objectKey === fullbody.objectKey
  ) {
    out.push(toExisting(identity))
  } else {
    if (identity) out.push(toExisting(identity))
    if (fullbody) out.push(toExisting(fullbody))
  }
  for (const ex of extras) {
    if (out.length >= MAX_ANGLE_IMAGES) break
    out.push(toExisting(ex))
  }
  return out.slice(0, MAX_ANGLE_IMAGES)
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
