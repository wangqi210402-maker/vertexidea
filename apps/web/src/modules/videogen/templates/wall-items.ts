import { displayCompactThumbUrl, type Template } from '@vertexidea/shared'
import {
  type MediaWallItem,
  wallAspectRatio,
} from '../../../components/MediaWall'

function formatDur(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Wall badge only. Job length is the reference file, never this hash. */
function templateDuration(t: Template): number {
  const tag = t.tags.find((x) => x.startsWith('dur:'))
  if (tag) {
    const n = Number(tag.slice(4))
    if (Number.isFinite(n) && n > 0) return n
  }
  const hash = [...t.id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return 12 + (hash % 11)
}

/** Videogen template masonry — still WebP thumb; hover may stream previewVideoUrl. */
export function videogenTemplateWallItems(
  templates: readonly Template[],
  selectedId?: string | null,
): MediaWallItem[] {
  return templates.map((tpl) => ({
    id: tpl.id,
    title: tpl.title,
    thumbUrl: displayCompactThumbUrl({ thumbUrl: tpl.thumbUrl }),
    previewVideoUrl: tpl.previewVideoUrl ?? null,
    mediaKind: tpl.kind === 'video' ? ('video' as const) : ('image' as const),
    aspectRatio: wallAspectRatio(tpl.id),
    badge: formatDur(templateDuration(tpl)),
    selected: selectedId != null && selectedId === tpl.id,
  }))
}
