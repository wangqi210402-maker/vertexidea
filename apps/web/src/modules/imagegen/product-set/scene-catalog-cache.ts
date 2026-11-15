/**
 * Pure helpers: catalog list/detail → ScenePick stubs/leaves + merge on refresh.
 */

import {
  displayCompactThumbUrl,
  displayFullUrl,
  type ImageSetDetail,
  type ImageSetListResponse,
  type ProductSetDetail,
  type ProductSetListResponse,
} from '@vertexidea/shared'
import { imageSetDetailToScenes, imageSetToPackStub } from './mappers'
import { sceneFolderKey, type ScenePick } from './types'

function catalogSetFolderKey(set: { id: string; name: string }): string {
  const name = set.name.trim()
  return name || set.id
}

function catalogSceneId(
  group: string,
  setId: string,
  name: string,
  index: number,
): string {
  return `set:${group}/${setId}/${index}:${name || 'scene'}`
}

/** aicgy product-set list → pack stubs (cover only). */
export function productSetListToStubs(
  data: ProductSetListResponse,
  groupFilter?: string,
): ScenePick[] {
  let sets = data.sets
  if (groupFilter && groupFilter !== 'all') {
    sets = sets.filter((s) => s.group === groupFilter)
  }
  return sets.map((s) => {
    const folderKey = catalogSetFolderKey(s)
    const cover = displayCompactThumbUrl({ coverUrl: s.coverUrl }) ?? ''
    const coverKey = String(s.coverKey ?? '').trim() || null
    return {
      id: `setpack:${s.group}/${s.id}`,
      name: s.name,
      thumbUrl: cover,
      imageUrl: cover,
      category: s.group,
      folderKey,
      setId: s.id,
      sceneCount: Math.max(1, s.count),
      packStub: true,
      assetId: null,
      objectKey: coverKey,
      thumbObjectKey: coverKey,
      removable: false,
    } satisfies ScenePick
  })
}

/** Private image-set list → pack stubs. */
export function imageSetListToStubs(
  data: ImageSetListResponse,
  groupFilter?: string,
): ScenePick[] {
  let sets = data.sets
  if (groupFilter && groupFilter !== 'all') {
    sets = sets.filter((s) => s.group === groupFilter)
  }
  return sets.map(imageSetToPackStub)
}

/** aicgy product-set detail → selectable leaves. */
export function productSetDetailToScenes(detail: ProductSetDetail): ScenePick[] {
  const folderKey = catalogSetFolderKey(detail)
  const scenes: ScenePick[] = []
  detail.scenes.forEach((sc, index) => {
    const thumb = displayCompactThumbUrl({ thumbUrl: sc.thumbUrl })
    // Prefer real original; preview=1 leaves imageUrl null (thumb-only sign).
    const full = displayFullUrl({ imageUrl: sc.imageUrl })
    const display = full ?? thumb
    if (!display) return
    const imageKey = String(sc.imageKey ?? '').trim() || null
    const thumbKey = String(sc.thumbKey ?? '').trim() || null
    scenes.push({
      id: catalogSceneId(detail.group, detail.id, sc.name, index),
      name: sc.name,
      thumbUrl: thumb ?? display,
      // Keep empty when preview — generate/download rehydrate via objectKey.
      imageUrl: full ?? '',
      category: detail.group,
      folderKey,
      setId: detail.id,
      sceneCount: 1,
      packStub: false,
      assetId: null,
      objectKey: imageKey || thumbKey,
      thumbObjectKey: thumbKey || imageKey,
      removable: false,
    })
  })
  return scenes
}

/** True when leaf still needs a full original signed URL (preview expand). */
export function sceneNeedsFullImageUrl(scene: ScenePick): boolean {
  if (scene.packStub) return false
  if (String(scene.imageUrl ?? '').trim()) return false
  return Boolean(String(scene.objectKey ?? '').trim())
}

export function imageSetDetailToCachedScenes(
  detail: ImageSetDetail,
): ScenePick[] {
  return imageSetDetailToScenes(detail)
}

/**
 * Keep expanded folder leaves when a stub refresh replaces the catalog.
 * Leaves whose folder no longer has a stub are dropped.
 */
export function mergeSceneCatalogStubs(
  stubs: ScenePick[],
  previous: ScenePick[],
): ScenePick[] {
  const stubFolders = new Set(
    stubs.filter((s) => s.packStub).map((s) => sceneFolderKey(s)),
  )
  const leaves: ScenePick[] = []
  for (const s of previous) {
    if (s.packStub) continue
    if (!stubFolders.has(sceneFolderKey(s))) continue
    leaves.push(s)
  }
  return [...stubs, ...leaves]
}

/** Warm-paint stubs from session catalog caches (no network). */
export function warmSceneStubsFromCaches(opts: {
  productSets: ProductSetListResponse | null
  imageSets: ImageSetListResponse | null
}): ScenePick[] {
  const out: ScenePick[] = []
  if (opts.productSets) out.push(...productSetListToStubs(opts.productSets))
  if (opts.imageSets) out.push(...imageSetListToStubs(opts.imageSets))
  return out
}
