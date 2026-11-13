import type {
  LibraryGarmentMediaRole,
  LibraryModelSlotRole,
  LibrarySceneMediaRole,
  RegisterLibraryGarmentMediaRequest,
  RegisterLibraryModelSlotRequest,
  RegisterLibrarySceneMediaRequest,
} from '@vertexidea/shared'
import type { ResolvedAngleKey } from './types'

function slotId(base: string, suffix: string): string {
  return `${base}_${suffix}`.slice(0, 48)
}

/**
 * Strategy: ordered angles → model slots.
 * 1 image dual-writes identity + fullbody (same objectKey) so ready / model-white stay valid.
 */
export function mapModelSlots(
  angles: ResolvedAngleKey[],
): RegisterLibraryModelSlotRequest[] {
  if (angles.length < 1) return []
  if (angles.length === 1) {
    const a = angles[0]!
    return [
      {
        id: a.existingId ?? a.localId,
        role: 'identity' satisfies LibraryModelSlotRole,
        objectKey: a.objectKey,
        thumbObjectKey: a.thumbObjectKey,
        sortOrder: 0,
      },
      {
        id: slotId(a.localId, 'fb'),
        role: 'fullbody' satisfies LibraryModelSlotRole,
        objectKey: a.objectKey,
        thumbObjectKey: a.thumbObjectKey,
        sortOrder: 1,
      },
    ]
  }
  const out: RegisterLibraryModelSlotRequest[] = [
    {
      id: angles[0]!.existingId ?? angles[0]!.localId,
      role: 'identity',
      objectKey: angles[0]!.objectKey,
      thumbObjectKey: angles[0]!.thumbObjectKey,
      sortOrder: 0,
    },
    {
      id: angles[1]!.existingId ?? angles[1]!.localId,
      role: 'fullbody',
      objectKey: angles[1]!.objectKey,
      thumbObjectKey: angles[1]!.thumbObjectKey,
      sortOrder: 1,
    },
  ]
  if (angles[2]) {
    out.push({
      id: angles[2].existingId ?? angles[2].localId,
      role: 'extra',
      objectKey: angles[2].objectKey,
      thumbObjectKey: angles[2].thumbObjectKey,
      sortOrder: 10,
    })
  }
  return out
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
