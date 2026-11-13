import { filterUploadImages } from '../../../lib/collect-upload-images'
import type { ClipboardEvent } from 'react'

/** One clipboard image often appears twice in items/files; keep unique Files. */
export function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return []
  const raw: File[] = []
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (file) raw.push(file)
  }
  if (raw.length === 0) {
    raw.push(...Array.from(data.files ?? []))
  }
  const seen = new Set<string>()
  const unique: File[] = []
  for (const file of filterUploadImages(raw)) {
    const key = `${file.type}:${file.size}:${file.name}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(file)
  }
  return unique
}

/**
 * Form-scoped paste handler (not window/document).
 * Image paste → onAddFiles; text paste passes through to focused inputs.
 */
export function createAnglePasteHandler(opts: {
  enabled: boolean
  onAddFiles: (files: File[]) => void
}): (e: ClipboardEvent) => void {
  return (e) => {
    if (!opts.enabled) return
    const files = filesFromClipboard(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    opts.onAddFiles(files)
  }
}
