import { thumbObjectKeyFor, type AssetKind } from '@vertexidea/shared'
import {
  uploadFileWithProgress,
  type UploadProgress,
} from '../api/upload'
import { createImagePreview } from './image-preview'

export type UploadWithPreviewOpts = {
  onProgress?: (p: UploadProgress) => void
  imageSetId?: string
  sceneId?: string
  libraryModelId?: string
  librarySlotId?: string
  libraryGarmentId?: string
  libraryMediaId?: string
  librarySceneId?: string
  /** When false, skip preview generation (e.g. video). Default true for images. */
  withPreview?: boolean
}

export type UploadWithPreviewResult = {
  objectKey: string
  thumbObjectKey: string | null
  contentType: string
  sizeBytes: number
}

/**
 * Upload original image (or video) then best-effort web preview sibling.
 * Preview failure never blocks the original upload.
 */
export async function uploadImageWithPreview(
  token: string,
  file: File,
  kind: AssetKind = 'image',
  opts: UploadWithPreviewOpts = {},
): Promise<UploadWithPreviewResult> {
  const original = await uploadFileWithProgress(token, file, kind, {
    onProgress: opts.onProgress,
    imageSetId: opts.imageSetId,
    sceneId: opts.sceneId,
    libraryModelId: opts.libraryModelId,
    librarySlotId: opts.librarySlotId,
    libraryGarmentId: opts.libraryGarmentId,
    libraryMediaId: opts.libraryMediaId,
    librarySceneId: opts.librarySceneId,
  })

  const wantPreview =
    opts.withPreview !== false &&
    (kind === 'image' || file.type.startsWith('image/'))

  if (!wantPreview) {
    return {
      objectKey: original.key,
      thumbObjectKey: null,
      contentType: original.contentType,
      sizeBytes: original.sizeBytes,
    }
  }

  let thumbObjectKey: string | null = null
  try {
    const preview = await createImagePreview(file)
    const ext = preview.type === 'image/jpeg' ? 'jpg' : 'webp'
    const thumbKey = thumbObjectKeyFor(original.key, ext)
    if (!thumbKey || thumbKey === original.key) {
      return {
        objectKey: original.key,
        thumbObjectKey: null,
        contentType: original.contentType,
        sizeBytes: original.sizeBytes,
      }
    }
    const uploaded = await uploadFileWithProgress(token, preview, 'image', {
      objectKey: thumbKey,
    })
    thumbObjectKey = uploaded.key
  } catch {
    thumbObjectKey = null
  }

  return {
    objectKey: original.key,
    thumbObjectKey,
    contentType: original.contentType,
    sizeBytes: original.sizeBytes,
  }
}
