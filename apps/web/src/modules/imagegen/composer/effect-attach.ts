/**
 * Effect-slot selection for 商品替换 — single leaf or product-set chip.
 * Web composer state only; never stuffed onto MediaRef.
 */
import {
  displayCompactThumbUrl,
  displayFullUrl,
  type ProductSetDetail,
  type ProductSetScene,
} from '@vertexidea/shared'
import {
  sceneToMediaRef,
  type MediaRef,
} from '../../../components/media-attach'
import type { ProductSetConfirmPayload } from '../gallery/ProductSetWall'

export type EffectAttachSelection =
  | { mode: 'single'; ref: MediaRef }
  | {
      mode: 'set'
      setKey: string
      name: string
      cover: MediaRef
      /** Submit order; each member.url is one effect unit. */
      members: MediaRef[]
    }

export function effectAttachHasEffect(
  selection: EffectAttachSelection | null | undefined,
): boolean {
  if (!selection) return false
  if (selection.mode === 'single') return Boolean(selection.ref.url.trim())
  return selection.members.length > 0
}

export function effectAttachUnitCount(
  selection: EffectAttachSelection | null | undefined,
): number {
  if (!selection) return 0
  if (selection.mode === 'single') return selection.ref.url.trim() ? 1 : 0
  return selection.members.length
}

/** Effect URLs for createJob / createJobBatch units (originals). */
export function effectAttachEffectUrls(
  selection: EffectAttachSelection,
): string[] {
  if (selection.mode === 'single') {
    const u = selection.ref.url.trim()
    return u ? [u] : []
  }
  return selection.members.map((m) => m.url.trim()).filter(Boolean)
}

/** Parallel objectKeys for effectAttachEffectUrls (durable detail authority). */
export function effectAttachEffectObjectKeys(
  selection: EffectAttachSelection,
): (string | null)[] {
  if (selection.mode === 'single') {
    if (!selection.ref.url.trim()) return []
    return [selection.ref.objectKey?.trim() || null]
  }
  const keys: (string | null)[] = []
  for (const m of selection.members) {
    if (!m.url.trim()) continue
    keys.push(m.objectKey?.trim() || null)
  }
  return keys
}

export function effectSelectionFromSingle(
  ref: MediaRef | null | undefined,
): EffectAttachSelection | null {
  if (!ref?.url.trim()) return null
  return { mode: 'single', ref }
}

export function productSetSceneToMediaRef(
  scene: ProductSetScene,
  index: number,
): MediaRef | null {
  const url = displayFullUrl({
    imageUrl: scene.imageUrl,
    thumbUrl: scene.thumbUrl,
  })
  if (!url) return null
  const id =
    scene.imageKey?.trim() ||
    scene.thumbKey?.trim() ||
    `scene:${scene.name}:${index}`
  return sceneToMediaRef({
    id,
    name: scene.name,
    url,
    thumbUrl: scene.thumbUrl,
    objectKey: scene.imageKey ?? null,
  })
}

function coverFromSet(
  set: ProductSetDetail,
  members: MediaRef[],
): MediaRef {
  const coverUrl =
    displayCompactThumbUrl({ coverUrl: set.coverUrl, thumbUrl: set.coverUrl }) ||
    set.coverUrl?.trim() ||
    ''
  if (coverUrl) {
    const cover = sceneToMediaRef({
      id: `cover:${set.group}/${set.id}`,
      name: set.name,
      url: coverUrl,
      thumbUrl: coverUrl,
    })
    if (cover) return cover
  }
  return members[0]!
}

export type EffectAttachSetSelection = Extract<
  EffectAttachSelection,
  { mode: 'set' }
>

/** Gallery 确认选用 → set selection. Null when no usable scene URLs. */
export function productSetConfirmToEffectSelection(
  payload: ProductSetConfirmPayload,
): EffectAttachSetSelection | null {
  const members = payload.scenes
    .map((scene, i) => productSetSceneToMediaRef(scene, i))
    .filter((r): r is MediaRef => r != null)
  if (members.length === 0) return null
  return {
    mode: 'set',
    setKey: `${payload.set.group}/${payload.set.id}`,
    name: payload.set.name,
    cover: coverFromSet(payload.set, members),
    members,
  }
}
