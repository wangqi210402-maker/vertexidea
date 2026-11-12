import { describe, expect, it } from 'vitest'
import { finalizeObjectKey, imageExtFromMime } from './media-ext.js'

describe('media-ext', () => {
  it('maps common image mimes', () => {
    expect(imageExtFromMime('image/jpeg')).toBe('.jpg')
    expect(imageExtFromMime('image/png; charset=binary')).toBe('.png')
    expect(imageExtFromMime('image/webp')).toBe('.webp')
    expect(imageExtFromMime('application/octet-stream')).toBe('.jpg')
  })

  it('finalizes keys without leaving .img', () => {
    expect(
      finalizeObjectKey('org/p/jobs/j/out_1.img', 'image/png', 'image'),
    ).toBe('org/p/jobs/j/out_1.png')
    expect(finalizeObjectKey('org/p/jobs/j/out_1', 'image/jpeg', 'image')).toBe(
      'org/p/jobs/j/out_1.jpg',
    )
    expect(finalizeObjectKey('org/p/jobs/j/out_1', 'video/mp4', 'video')).toBe(
      'org/p/jobs/j/out_1.mp4',
    )
  })
})
