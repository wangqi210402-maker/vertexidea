import type {
  LibraryGarmentMediaRole,
  LibraryModelSlotRole,
  LibrarySceneMediaRole,
  RegisterLibraryGarmentMediaRequest,
  RegisterLibraryModelSlotRequest,
  RegisterLibrarySceneMediaRequest,
} from '@vertexidea/shared'
import type { ResolvedAngleKey } from './types'

/**
 * Strategy: ordered angles → model slots.
 * One portrait per model — only `identity` (whole-set replace drops fullbody/extra).
 */
export function mapModelSlots(
  angles: ResolvedAngleKey[],
): RegisterLibraryModelSlotRequest[] {
  if (angles.length < 1) return []
  const a = angles[0]!
  return [
    {
      id: a.existingId ?? a.localId,
      role: 'identity' satisfies LibraryModelSlotRole,
      objectKey: a.objectKey,
      thumbObjectKey: a.thumbObjectKey,
      sortOrder: 0,
    },
  ]
}

/** Strategy: ordered angles → garment media (primary + other). */
export function mapGarmentMedia(
  angles: ResolvedAngleKey[],
): RegisterLibraryGarmentMediaRequest[] {
  return angles.map((a, i) => ({
    id: a.existingId ?? a.localId,
    role: (i === 0
      ? 'primary'
      : 'other') satisfies LibraryGarmentMediaRole,
    objectKey: a.objectKey,
    thumbObjectKey: a.thumbObjectKey,
    sortOrder: i === 0 ? 0 : 10 + i,
  }))
}

/** Strategy: ordered angles → scene media (primary + other). */
export function mapSceneMedia(
  angles: ResolvedAngleKey[],
): RegisterLibrarySceneMediaRequest[] {
  return angles.map((a, i) => ({
    id: a.existingId ?? a.localId,
    role: (i === 0
      ? 'primary'
      : 'other') satisfies LibrarySceneMediaRole,
    objectKey: a.objectKey,
    thumbObjectKey: a.thumbObjectKey,
    sortOrder: i === 0 ? 0 : 10 + i,
  }))
}
