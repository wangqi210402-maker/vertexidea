import {
  displayCompactThumbUrl,
  mediaObjectPinKey,
  type Template,
} from '@vertexidea/shared'
import {
  CATALOG_WALL_ASPECT,
  type MediaWallItem,
} from '../../components/MediaWall'
import type { CatalogSetCard } from './catalogCache'
import { videoCategoryLabel } from './videoCategories'

export { CATALOG_WALL_ASPECT }
export const SET_WALL_ASPECT = CATALOG_WALL_ASPECT
export const VIDEO_WALL_ASPECT = '4 / 5'

export function catalogSetWallItems(
  sets: readonly CatalogSetCard[],
): MediaWallItem[] {
  return sets.map((set) => {
    const isMine = set.source === 'private'
    return {
      id: `${set.source}:${set.id}`,
      title: set.name,
      thumbUrl: displayCompactThumbUrl({ coverUrl: set.coverUrl }),
      mediaKind: 'image' as const,
      aspectRatio: CATALOG_WALL_ASPECT,
      badge: isMine ? '我的' : '系统',
      badgePlacement: 'start' as const,
      badgeTone: 'neutral' as const,
      meta: `${set.group} · ${set.count} 张`,
    }
  })
}

export function videoTemplateWallItems(
  videos: readonly Template[],
  selectedId?: string | null,
): MediaWallItem[] {
  return videos.map((tpl) => ({
    id: tpl.id,
    title: tpl.title,
    thumbUrl: displayCompactThumbUrl({ thumbUrl: tpl.thumbUrl }),
    thumbObjectKey: mediaObjectPinKey(tpl.thumbUrl),
    previewVideoUrl: tpl.previewVideoUrl ?? null,
    mediaKind: 'video' as const,
    aspectRatio: VIDEO_WALL_ASPECT,
    meta: `${tpl.origin === 'system' ? '系统' : '我的'} · ${videoCategoryLabel(tpl.tags)}`,
    selected: selectedId != null && selectedId === tpl.id,
  }))
}

export function parseCatalogSetWallId(
  wallId: string,
): { source: 'public' | 'private'; id: string } | null {
  const i = wallId.indexOf(':')
  if (i <= 0) return null
  const source = wallId.slice(0, i)
  const id = wallId.slice(i + 1)
  if ((source !== 'public' && source !== 'private') || !id) return null
  return { source, id }
}
