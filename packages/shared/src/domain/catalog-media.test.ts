import { describe, expect, it } from 'vitest'
import {
  isCatalogImageKey,
  mediaObjectPinKey,
  signedMediaPinKey,
} from './catalog-media.js'

describe('catalog media keys', () => {
  it('treats aicgy/image as the public pack', () => {
    expect(isCatalogImageKey('aicgy/image/平底鞋/s1/1.thumb.webp')).toBe(true)
    expect(isCatalogImageKey(' org/proj/jobs/a.png ')).toBe(false)
    expect(isCatalogImageKey('')).toBe(false)
    expect(isCatalogImageKey(null)).toBe(false)
  })

  it('pins catalog keys and tenant keys', () => {
    expect(signedMediaPinKey('aicgy/image/平底鞋/s1/1.thumb.webp')).toBe(
      'aicgy/image/平底鞋/s1/1.thumb.webp',
    )
    expect(signedMediaPinKey('  org/proj/assets/a.jpg ')).toBe(
      'org/proj/assets/a.jpg',
    )
    expect(signedMediaPinKey(null)).toBeNull()
    expect(signedMediaPinKey('  ')).toBeNull()
  })

  it('pins a media URL by its object path, ignoring the signature', () => {
    expect(
      mediaObjectPinKey(
        'https://cdn.example/vertexidea/dev/templates/video/V043.webp?X-Amz-Signature=abc',
      ),
    ).toBe('templates/video/V043.webp')
    expect(
      mediaObjectPinKey(
        `https://cdn.example/dev/aicgy/image/${encodeURIComponent('平底鞋')}/s1/1.thumb.webp`,
      ),
    ).toBe('aicgy/image/平底鞋/s1/1.thumb.webp')
    expect(mediaObjectPinKey('https://cdn.example/other/a.webp')).toBeNull()
    expect(mediaObjectPinKey(null)).toBeNull()
  })
})
