import {
  displayCompactThumbUrl,
  type LibraryGarmentSummary,
  type LibraryModelSummary,
  type LibrarySceneSummary,
} from '@vertexidea/shared'
import {
  CATALOG_WALL_ASPECT,
  type MediaWallItem,
} from '../../components/MediaWall'

type LibraryWallSource =
  | LibraryModelSummary
  | LibraryGarmentSummary
  | LibrarySceneSummary

function libraryMeta(item: LibraryWallSource): string {
  const notes = item.notes?.trim()
  if (notes) return notes
  if (item.categoryName?.trim()) return item.categoryName.trim()
  return item.ready ? '可引用' : '缺图'
}

function toLibraryWallItem(item: LibraryWallSource): MediaWallItem {
  return {
    id: item.id,
    title: item.name,
    thumbUrl: displayCompactThumbUrl({ coverUrl: item.coverUrl }),
    thumbObjectKey: item.coverThumbObjectKey ?? item.coverObjectKey ?? null,
    mediaKind: 'image',
    aspectRatio: CATALOG_WALL_ASPECT,
    badge: item.ready ? '可引用' : '缺图',
    badgePlacement: 'start',
    badgeTone: item.ready ? 'neutral' : 'warn',
    meta: libraryMeta(item),
  }
}

export function modelWallItems(
  models: readonly LibraryModelSummary[],
): MediaWallItem[] {
  return models.map(toLibraryWallItem)
}

export function garmentWallItems(
  garments: readonly LibraryGarmentSummary[],
): MediaWallItem[] {
  return garments.map(toLibraryWallItem)
}

export function sceneWallItems(
  scenes: readonly LibrarySceneSummary[],
): MediaWallItem[] {
  return scenes.map(toLibraryWallItem)
}
