import type { ExportImageFormat } from '@vertexidea/shared'

const MIME: Record<ExportImageFormat, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

function normalizeType(type: string | undefined): string {
  return (type ?? '').toLowerCase().split(';')[0]?.trim() ?? ''
}

/**
 * Re-encode an image blob to the preferred format in-browser.
 * On failure (decode/canvas), returns the original blob unchanged.
 */
export async function reencodeImageBlob(
  blob: Blob,
  format: ExportImageFormat,
): Promise<Blob> {
  const target = MIME[format]
  const current = normalizeType(blob.type)
  if (current === target) return blob
  // JPEG aliases
  if (format === 'jpg' && (current === 'image/jpeg' || current === 'image/jpg')) {
    return blob
  }

  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return blob
    }
    if (format === 'jpg') {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()

    const quality = format === 'png' ? undefined : 0.92
    const out = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), target, quality)
    })
    return out ?? blob
  } catch {
    return blob
  }
}

export function exportImageExt(format: ExportImageFormat): string {
  return `.${format}`
}

export function exportImageMime(format: ExportImageFormat): string {
  return MIME[format]
}
