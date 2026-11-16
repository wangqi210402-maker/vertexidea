import type { Template } from '../domain/templates.js'

/** One filter chip / Select option on the videogen shared wall. */
export type VideogenWallCategory = {
  id: string
  label: string
}

/**
 * Shared videogen wall taxonomy. Today only one category; expand here when
 * product adds more — API and web both import this list.
 */
export const VIDEOGEN_WALL_CATEGORIES: readonly VideogenWallCategory[] = [
  { id: 'video-template', label: '视频模板' },
] as const

export const VIDEOGEN_WALL_DEFAULT_CATEGORY_ID =
  VIDEOGEN_WALL_CATEGORIES[0]!.id

export function isVideogenWallCategoryId(value: string): boolean {
  return VIDEOGEN_WALL_CATEGORIES.some((c) => c.id === value)
}

/** Public catalog response for the videogen template wall (guest-readable). */
export type VideoTemplateCatalogResponse = {
  items: Template[]
  categories: VideogenWallCategory[]
  page: number
  pageSize: number
  total: number
}
