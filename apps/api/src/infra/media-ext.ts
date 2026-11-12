/** Map image Content-Type → object-key extension. Unknown image → `.jpg`. */
export function imageExtFromMime(mimeType: string): string {
  const m = mimeType.toLowerCase().split(';')[0]?.trim() ?? ''
  if (m === 'image/jpeg' || m === 'image/jpg') return '.jpg'
  if (m === 'image/png') return '.png'
  if (m === 'image/webp') return '.webp'
  if (m === 'image/gif') return '.gif'
  return '.jpg'
}

/**
 * Strip a trailing short extension and append one derived from mime / kind.
 * Call after the real Content-Type is known so keys are never `.img`.
 */
export function finalizeObjectKey(
  key: string,
  mimeType: string,
  kind: 'image' | 'video' = 'image',
): string {
  const base = key.replace(/\.[a-zA-Z0-9]{2,5}$/i, '')
  if (kind === 'video') return `${base}.mp4`
  return `${base}${imageExtFromMime(mimeType)}`
}
