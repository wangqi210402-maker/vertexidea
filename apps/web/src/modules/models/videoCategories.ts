/** Video template category chips — shared by wall filters and create dialog. */
export const VIDEO_CATEGORIES = [
  { id: '', label: '全部' },
  { id: '产品展示', label: '产品展示' },
  { id: '剧情演绎', label: '剧情演绎' },
  { id: '口播', label: '口播' },
  { id: '穿搭', label: '穿搭' },
  { id: '场景', label: '场景' },
] as const

export type VideoCategoryId = (typeof VIDEO_CATEGORIES)[number]['id']

/** Categories selectable when creating a video template (excludes「全部」). */
export const VIDEO_CATEGORY_OPTIONS = VIDEO_CATEGORIES.filter(
  (c) => c.id !== '',
) as ReadonlyArray<{
  id: Exclude<VideoCategoryId, ''>
  label: string
}>

export function videoCategoryLabel(tags: string[]): string {
  return (
    VIDEO_CATEGORY_OPTIONS.find((c) => tags.includes(c.id))?.label ?? '视频'
  )
}
