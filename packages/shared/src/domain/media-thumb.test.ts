import { describe, expect, it } from 'vitest'
import {
  displayFullUrl,
  displayThumbUrl,
  thumbObjectKeyFor,
} from './media-thumb.js'

describe('media-thumb', () => {
  it('thumbObjectKeyFor swaps extension', () => {
    expect(thumbObjectKeyFor('org/proj/assets/upl_1.jpg')).toBe(
      'org/proj/assets/upl_1.thumb.webp',
    )
    expect(thumbObjectKeyFor('org/proj/assets/upl_1.png', 'jpg')).toBe(
      'org/proj/assets/upl_1.thumb.jpg',
    )
    expect(thumbObjectKeyFor('org/proj/assets/upl_1.thumb.webp')).toBe(
      'org/proj/assets/upl_1.thumb.webp',
    )
  })

  it('displayThumbUrl prefers thumb', () => {
    expect(displayThumbUrl({ thumbUrl: 't', url: 'f', imageUrl: 'i' })).toBe(
      't',
    )
    expect(displayThumbUrl({ url: 'f' })).toBe('f')
    expect(displayThumbUrl({})).toBeNull()
  })

  it('displayFullUrl prefers image/original', () => {
    expect(
      displayFullUrl({ imageUrl: 'i', url: 'f', thumbUrl: 't' }),
    ).toBe('i')
    expect(displayFullUrl({ url: 'f', thumbUrl: 't' })).toBe('f')
    expect(
      displayFullUrl({ coverFullUrl: 'cf', coverUrl: 'c', thumbUrl: 't' }),
    ).toBe('cf')
  })

  it('returns null when all signed URL fields are missing or blank', () => {
    const blank = {
      thumbUrl: '  ',
      url: '',
      imageUrl: null,
      coverUrl: undefined,
      coverFullUrl: '  ',
    }
    expect(displayThumbUrl(blank)).toBeNull()
    expect(
      displayFullUrl({
        thumbUrl: blank.thumbUrl,
        url: blank.url,
        imageUrl: blank.imageUrl,
        coverFullUrl: blank.coverFullUrl,
        coverUrl: blank.coverUrl,
      }),
    ).toBeNull()
  })
})
