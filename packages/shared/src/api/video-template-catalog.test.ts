import { describe, expect, it } from 'vitest'
import {
  VIDEOGEN_WALL_CATEGORIES,
  VIDEOGEN_WALL_DEFAULT_CATEGORY_ID,
  isVideogenWallCategoryId,
} from './video-template-catalog.js'

describe('videogen wall taxonomy', () => {
  it('ships a single shared category today', () => {
    expect(VIDEOGEN_WALL_CATEGORIES).toHaveLength(1)
    expect(VIDEOGEN_WALL_DEFAULT_CATEGORY_ID).toBe('video-template')
    expect(VIDEOGEN_WALL_CATEGORIES[0]?.label).toBe('视频模板')
  })

  it('accepts only known category ids', () => {
    expect(isVideogenWallCategoryId('video-template')).toBe(true)
    expect(isVideogenWallCategoryId('featured')).toBe(false)
  })
})
