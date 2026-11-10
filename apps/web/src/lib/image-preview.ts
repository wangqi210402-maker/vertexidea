import {
  MEDIA_THUMB_MAX_EDGE,
  MEDIA_THUMB_QUALITY,
} from '@vertexidea/shared'
import { computePosterSize } from './video-poster'

export type CreateImagePreviewOptions = {
  /** Longest edge in px; default MEDIA_THUMB_MAX_EDGE (512). */
  maxEdge?: number
  quality?: number
}

export const IMAGE_PREVIEW_ERROR = '无法生成网页预览图'

function previewFileName(
  sourceName: string,
  mimeType: 'image/webp' | 'image/jpeg',
): string {
  const base = sourceName.replace(/\.[^.]+$/, '') || 'image'
  const ext = mimeType === 'image/jpeg' ? 'jpg' : 'webp'
  return `${base}.thumb.${ext}`
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(IMAGE_PREVIEW_ERROR))
    img.src = url
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

/**
 * Browser-only: resize an image File to a web preview (WebP preferred, JPEG fallback).
 * Throws IMAGE_PREVIEW_ERROR on decode / empty blob failure.
 */
export async function createImagePreview(
  file: File,
  opts: CreateImagePreviewOptions = {},
): Promise<File> {
  if (typeof document === 'undefined') {
    throw new Error(IMAGE_PREVIEW_ERROR)
  }
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
    throw new Error(IMAGE_PREVIEW_ERROR)
  }

  const maxEdge = opts.maxEdge ?? MEDIA_THUMB_MAX_EDGE
  const quality = opts.quality ?? MEDIA_THUMB_QUALITY
  const objectUrl = URL.createObjectURL(file)

  try {
    const img = await loadImage(objectUrl)
    const { width, height } = computePosterSize(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxEdge,
    )
    if (width < 2 || height < 2) throw new Error(IMAGE_PREVIEW_ERROR)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(IMAGE_PREVIEW_ERROR)
    ctx.drawImage(img, 0, 0, width, height)

    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp'
    let blob = await canvasToBlob(canvas, mimeType, quality)
    if (!blob || blob.size <= 0) {
      mimeType = 'image/jpeg'
      blob = await canvasToBlob(canvas, mimeType, quality)
    }
    if (!blob || blob.size <= 0) throw new Error(IMAGE_PREVIEW_ERROR)

    return new File([blob], previewFileName(file.name, mimeType), {
      type: mimeType,
    })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
