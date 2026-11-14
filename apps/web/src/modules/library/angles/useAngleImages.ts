import { useCallback, useState } from 'react'
import {
  MAX_ANGLE_IMAGES,
  type AngleImageDraft,
  type AngleImageExisting,
} from './types'

export type UseAngleImagesOptions = {
  /** Max images in this editor (default MAX_ANGLE_IMAGES). */
  max?: number
}

function newLocalId(): string {
  return `ang_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

function revokeDraft(d: AngleImageDraft) {
  if (d.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(d.previewUrl)
}

function revokeAll(list: AngleImageDraft[]) {
  list.forEach(revokeDraft)
}

function fromExisting(
  rows: AngleImageExisting[],
  max: number,
): AngleImageDraft[] {
  return rows.slice(0, max).map((row) => ({
    localId: row.id || newLocalId(),
    file: null,
    previewUrl: null,
    existingUrl: row.previewUrl,
    existingObjectKey: row.objectKey,
    existingThumbKey: row.thumbObjectKey ?? null,
    existingId: row.id,
  }))
}

export function useAngleImages(options: UseAngleImagesOptions = {}) {
  const max = options.max ?? MAX_ANGLE_IMAGES
  const [images, setImages] = useState<AngleImageDraft[]>([])
  const [dirty, setDirty] = useState(false)

  const clear = useCallback(() => {
    setImages((prev) => {
      revokeAll(prev)
      return []
    })
    setDirty(false)
  }, [])

  const setFromExisting = useCallback(
    (rows: AngleImageExisting[]) => {
      setImages((prev) => {
        revokeAll(prev)
        return fromExisting(rows, max)
      })
      setDirty(false)
    },
    [max],
  )

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).filter(Boolean)
      if (list.length === 0) return
      setImages((prev) => {
        const room = max - prev.length
        if (room <= 0) return prev
        const next = list.slice(0, room).map((file) => ({
          localId: newLocalId(),
          file,
          previewUrl: URL.createObjectURL(file),
        }))
        return [...prev, ...next]
      })
      setDirty(true)
    },
    [max],
  )

  const replaceAt = useCallback((index: number, file: File | null) => {
    setImages((prev) => {
      const cur = prev[index]
      if (!cur) return prev
      if (cur.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(cur.previewUrl)
      const copy = prev.slice()
      if (file) {
        copy[index] = {
          ...cur,
          file,
          previewUrl: URL.createObjectURL(file),
        }
      } else {
        copy[index] = {
          ...cur,
          file: null,
          previewUrl: null,
          existingUrl: null,
          existingObjectKey: null,
          existingThumbKey: null,
          existingId: undefined,
        }
      }
      return copy
    })
    setDirty(true)
  }, [])

  const removeAt = useCallback((index: number) => {
    setImages((prev) => {
      const hit = prev[index]
      if (hit) revokeDraft(hit)
      return prev.filter((_, i) => i !== index)
    })
    setDirty(true)
  }, [])

  const canAdd = images.length < max
  const hasImage = images.some(
    (d) => Boolean(d.file) || Boolean(d.existingObjectKey),
  )

  return {
    images,
    dirty,
    canAdd,
    hasImage,
    max,
    setFromExisting,
    addFiles,
    replaceAt,
    removeAt,
    clear,
  }
}
