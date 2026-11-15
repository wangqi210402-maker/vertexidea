/**
 * Pure mappers from library DTOs → product-set picker rows.
 */

import {
  displayCompactThumbUrl,
  displayFullUrl,
  type ImageSetDetail,
  type ImageSetSummary,
} from '@vertexidea/shared'
import type { ProductPick, ScenePick } from './types'

export function productToPick(p: {
  id: string
  name: string
  coverUrl?: string | null
  sku?: string | null
  category?: string | null
  coverObjectKey?: string | null
  assetCount?: number
  assets?: readonly unknown[]
}): ProductPick {
  const assetCount = Math.max(1, p.assetCount ?? p.assets?.length ?? 1)
  return {
    id: p.id,
    name: p.name,
    // Grid preview — API coverUrl already prefers WebP thumb when present.
    url: displayCompactThumbUrl({ coverUrl: p.coverUrl }) ?? '',
    sku: p.sku ?? null,
    category: p.category ?? null,
    coverObjectKey: p.coverObjectKey ?? null,
    assetCount,
    removable: true,
  }
}

export function productDetailToPick(product: {
  id: string
  name: string
  coverUrl?: string | null
  sku?: string | null
  category?: string | null
  coverObjectKey?: string | null
  assetCount?: number
  assets?: readonly unknown[]
}): ProductPick {
  return productToPick(product)
}

/** Pack stub id for a private template-center image set. */
export function imageSetPackStubId(setId: string): string {
  return `imgset:${setId}`
}

export function parseImageSetPackStubId(id: string): string | null {
  const m = /^imgset:(.+)$/.exec(id)
  return m?.[1] ?? null
}

/** Overview card for a private image set (cover only). */
export function imageSetToPackStub(set: ImageSetSummary): ScenePick {
  const cover = displayCompactThumbUrl({ coverUrl: set.coverUrl }) ?? ''
  const folderKey = set.name.trim() || set.id
  const coverKey = String(set.coverObjectKey ?? '').trim() || null
  return {
    id: imageSetPackStubId(set.id),
    name: set.name,
    thumbUrl: cover,
    imageUrl: cover,
    category: set.group,
    folderKey,
    setId: set.id,
    sceneCount: Math.max(1, set.count),
    packStub: true,
    assetId: null,
    objectKey: coverKey,
    thumbObjectKey: coverKey,
    removable: false,
  }
}

/** Expand a private image set into selectable scene leaves. */
export function imageSetDetailToScenes(detail: ImageSetDetail): ScenePick[] {
  const folderKey = detail.name.trim() || detail.id
  const out: ScenePick[] = []
  detail.scenes.forEach((sc, index) => {
    const imageUrl = displayFullUrl({
      imageUrl: sc.imageUrl,
      thumbUrl: sc.thumbUrl,
    })
    if (!imageUrl) return
    const thumb = displayCompactThumbUrl({ thumbUrl: sc.thumbUrl })
    const fullKey = String(sc.objectKey ?? '').trim() || null
    const thumbKey =
      String(sc.thumbObjectKey ?? '').trim() || fullKey
    out.push({
      id: `imgset:${detail.id}/${index}:${sc.name || sc.id}`,
      name: sc.name || `场景 ${index + 1}`,
      thumbUrl: thumb ?? '',
      imageUrl,
      category: detail.group,
      folderKey,
      setId: detail.id,
      sceneCount: 1,
      packStub: false,
      assetId: null,
      objectKey: fullKey,
      thumbObjectKey: thumbKey,
      removable: false,
    })
  })
  return out
}
