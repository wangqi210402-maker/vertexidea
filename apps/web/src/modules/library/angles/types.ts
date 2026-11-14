/** Ordered multi-angle draft for library model / garment / scene editors. */

/** Garment / scene multi-angle default. */
export const MAX_ANGLE_IMAGES = 3

/** Model library: one portrait image per model. */
export const MAX_MODEL_ANGLE_IMAGES = 1

export type AngleImageDraft = {
  localId: string
  file: File | null
  previewUrl: string | null
  existingUrl?: string | null
  existingObjectKey?: string | null
  existingThumbKey?: string | null
  existingId?: string
}

export type AngleImageExisting = {
  id: string
  objectKey: string
  thumbObjectKey?: string | null
  previewUrl: string | null
}

/** One resolved object key per angle index (after upload or reuse). */
export type ResolvedAngleKey = {
  localId: string
  objectKey: string
  thumbObjectKey: string | null
  existingId?: string
}
