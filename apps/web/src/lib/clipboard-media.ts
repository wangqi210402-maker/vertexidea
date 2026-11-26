import type { ClipboardEvent } from 'react'
import { filterUploadImages, isUploadImage } from './collect-upload-images'

function isUploadVideo(file: File): boolean {
  if (file.type.toLowerCase().startsWith('video/')) return true
  const base = file.name.split(/[/\\]/).pop() ?? file.name
  const dot = base.lastIndexOf('.')
  if (dot < 0) return false
  const ext = base.slice(dot + 1).toLowerCase()
  return ['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)
}

function dedupeFiles(files: File[]): File[] {
  const seen = new Set<string>()
  const unique: File[] = []
  for (const file of files) {
    const key = `${file.type}:${file.size}:${file.name}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(file)
  }
  return unique
}

/**
 * One clipboard image often appears twice in items/files; keep unique Files.
 * `accept: 'any'` keeps images and common video files for composer paste.
 */
export function mediaFilesFromClipboard(
  data: DataTransfer | null,
  accept: 'image' | 'video' | 'any' = 'image',
): File[] {
  if (!data) return []
  const raw: File[] = []
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue
    if (accept === 'image' && !item.type.startsWith('image/')) continue
    if (accept === 'video' && !item.type.startsWith('video/')) continue
    if (
      accept === 'any' &&
      !item.type.startsWith('image/') &&
      !item.type.startsWith('video/')
    ) {
      continue
    }
    const file = item.getAsFile()
    if (file) raw.push(file)
  }
  if (raw.length === 0) {
    raw.push(...Array.from(data.files ?? []))
  }
  const filtered =
    accept === 'image'
      ? filterUploadImages(raw)
      : accept === 'video'
        ? raw.filter(isUploadVideo)
        : raw.filter((f) => isUploadImage(f) || isUploadVideo(f))
  return dedupeFiles(filtered)
}

/** @deprecated Prefer mediaFilesFromClipboard(..., 'image') */
export function filesFromClipboard(data: DataTransfer | null): File[] {
  return mediaFilesFromClipboard(data, 'image')
}

/**
 * Form-scoped paste handler (not window/document).
 * Matching media → onAddFiles; text paste passes through to focused inputs.
 */
export function createMediaPasteHandler(opts: {
  enabled: boolean
  accept?: 'image' | 'video' | 'any'
  onAddFiles: (files: File[]) => void
}): (e: ClipboardEvent) => void {
  return (e) => {
    if (!opts.enabled) return
    const files = mediaFilesFromClipboard(e.clipboardData, opts.accept ?? 'image')
    if (files.length === 0) return
    e.preventDefault()
    opts.onAddFiles(files)
  }
}

/** Library angles alias — image-only paste. */
export function createAnglePasteHandler(opts: {
  enabled: boolean
  onAddFiles: (files: File[]) => void
}): (e: ClipboardEvent) => void {
  return createMediaPasteHandler({ ...opts, accept: 'image' })
}
