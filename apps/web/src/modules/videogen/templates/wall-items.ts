import {
  displayCompactThumbUrl,
  mediaObjectPinKey,
  type Template,
} from '@vertexidea/shared'
import {
  type MediaWallItem,
  wallAspectRatio,
} from '../../../components/MediaWall'
import {
  formatTemplateDuration,
  templateDurationSec,
} from './template-duration'

export { formatTemplateDuration, templateDurationSec } from './template-duration'

/** Videogen template masonry — still WebP thumb; hover may stream previewVideoUrl. */
export function videogenTemplateWallItems(
  templates: readonly Template[],
  selectedId?: string | null,
): MediaWallItem[] {
  return templates.map((tpl) => {
    const dur = templateDurationSec(tpl)
    return {
      id: tpl.id,
      title: tpl.title,
      thumbUrl: displayCompactThumbUrl({ thumbUrl: tpl.thumbUrl }),
      thumbObjectKey: mediaObjectPinKey(tpl.thumbUrl),
      previewVideoUrl: tpl.previewVideoUrl ?? null,
      mediaKind: tpl.kind === 'video' ? ('video' as const) : ('image' as const),
      aspectRatio: wallAspectRatio(tpl.id),
      ...(dur != null ? { badge: formatTemplateDuration(dur) } : {}),
      selected: selectedId != null && selectedId === tpl.id,
    }
  })
}
