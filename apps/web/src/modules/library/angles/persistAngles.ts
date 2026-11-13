import type { AngleImageDraft, ResolvedAngleKey } from './types'

export type RunAngleUpload = (input: {
  token: string
  label: string
  files: File[]
  kind: 'image'
  libraryModelId?: string
  librarySlotIds?: string[]
  libraryGarmentId?: string
  libraryMediaIds?: string[]
  librarySceneId?: string
  onUploaded?: (result: {
    index: number
    objectKey: string
    thumbObjectKey: string | null
  }) => void | Promise<void>
}) => Promise<{ failures: string[] }>

export type PersistAnglesScope =
  | { kind: 'model'; entityId: string }
  | { kind: 'garment'; entityId: string }
  | { kind: 'scene'; entityId: string }

/**
 * Upload new angle files via transfer facade; resolve object keys in draft order.
 * Skips network when `dirty` is false.
 */
export async function resolveAngleKeys(input: {
  token: string
  label: string
  images: AngleImageDraft[]
  dirty: boolean
  scope: PersistAnglesScope
  runUpload: RunAngleUpload
}): Promise<
  | { ok: true; skipped: true }
  | { ok: true; skipped: false; resolved: ResolvedAngleKey[] }
  | { ok: false; error: string }
> {
  const { images, dirty, token, label, scope, runUpload } = input
  if (!dirty) return { ok: true, skipped: true }

  const usable = images.filter(
    (d) => Boolean(d.file) || Boolean(d.existingObjectKey),
  )
  if (usable.length < 1) {
    return { ok: false, error: '至少需要一张参考图' }
  }

  const needUpload = usable
    .map((d, index) => ({ d, index }))
    .filter((x) => Boolean(x.d.file))

  const uploaded = new Map<
    string,
    { objectKey: string; thumbObjectKey: string | null }
  >()

  if (needUpload.length > 0) {
    const files = needUpload.map((x) => x.d.file!)
    const ids = needUpload.map((x) => x.d.localId)
    const { failures } = await runUpload({
      token,
      label,
      files,
      kind: 'image',
      ...(scope.kind === 'model'
        ? { libraryModelId: scope.entityId, librarySlotIds: ids }
        : scope.kind === 'garment'
          ? { libraryGarmentId: scope.entityId, libraryMediaIds: ids }
          : { librarySceneId: scope.entityId, libraryMediaIds: ids }),
      onUploaded: async (result) => {
        const draft = needUpload[result.index]?.d
        if (!draft) return
        uploaded.set(draft.localId, {
          objectKey: result.objectKey,
          thumbObjectKey: result.thumbObjectKey,
        })
      },
    })
    if (failures.length > 0) {
      return { ok: false, error: failures[0] ?? '上传失败' }
    }
  }

  const resolved: ResolvedAngleKey[] = []
  for (const d of usable) {
    const up = uploaded.get(d.localId)
    if (up) {
      resolved.push({
        localId: d.localId,
        objectKey: up.objectKey,
        thumbObjectKey: up.thumbObjectKey,
        existingId: d.existingId,
      })
    } else if (d.existingObjectKey) {
      resolved.push({
        localId: d.localId,
        objectKey: d.existingObjectKey,
        thumbObjectKey: d.existingThumbKey ?? null,
        existingId: d.existingId,
      })
    }
  }

  if (resolved.length < 1) {
    return { ok: false, error: '至少需要一张参考图' }
  }

  return { ok: true, skipped: false, resolved }
}
