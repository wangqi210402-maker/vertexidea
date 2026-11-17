import { describe, expect, it } from 'vitest'
import { isCatalogImageKey, signedMediaPinKey } from './catalog-media.js'

describe('catalog media keys', () => {
  it('treats aicgy/image as the public pack', () => {
    expect(isCatalogImageKey('aicgy/image/平底鞋/s1/1.thumb.webp')).toBe(true)
    expect(isCatalogImageKey(' org/proj/jobs/a.png ')).toBe(false)
    expect(isCatalogImageKey('')).toBe(false)
    expect(isCatalogImageKey(null)).toBe(false)
  })

  it('does not pin catalog keys and keeps tenant keys', () => {
    expect(signedMediaPinKey('aicgy/image/平底鞋/s1/1.thumb.webp')).toBeNull()
    expect(signedMediaPinKey('  org/proj/assets/a.jpg ')).toBe(
      'org/proj/assets/a.jpg',
    )
    expect(signedMediaPinKey(null)).toBeNull()
  })
})
