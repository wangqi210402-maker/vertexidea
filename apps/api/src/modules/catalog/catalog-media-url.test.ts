import { describe, expect, it } from 'vitest'
import {
  CATALOG_SIGN_WINDOW_SEC,
  CATALOG_SIGNED_CACHE_CONTROL,
  catalogPublicUrl,
  catalogSignWindow,
  resolveCatalogPublicBase,
  unsignedObjectKeyFromMediaUrl,
} from './catalog-media-url.js'

describe('catalog public URL', () => {
  it('joins the base and encodes each segment without a signature', () => {
    const url = catalogPublicUrl(
      'https://cdn.example/vertexidea/dev/',
      'aicgy/image/平底鞋/s1/1.thumb.webp',
    )
    expect(url).toBe(
      `https://cdn.example/vertexidea/dev/aicgy/image/${encodeURIComponent('平底鞋')}/s1/1.thumb.webp`,
    )
    expect(url).not.toContain('X-Amz-')
    expect(url).not.toContain('?')
  })

  it('refuses a tenant key', () => {
    expect(() =>
      catalogPublicUrl('https://cdn.example/dev', 'org/proj/jobs/a.jpg'),
    ).toThrow(/aicgy\/image/)
  })

  it('serves the template base only when public catalog reads are explicit', () => {
    expect(
      resolveCatalogPublicBase({
        templateMediaPublicBase: 'https://cdn.example/dev/',
        catalogMediaPublic: true,
      }),
    ).toBe('https://cdn.example/dev')
    expect(
      resolveCatalogPublicBase({
        templateMediaPublicBase: 'https://cdn.example/dev',
      }),
    ).toBeNull()
    expect(
      resolveCatalogPublicBase({
        templateMediaPublicBase: 'https://cdn.example/dev',
        catalogMediaPublic: false,
      }),
    ).toBeNull()
    expect(resolveCatalogPublicBase({})).toBeNull()
  })

  it('recovers a logical key from an unsigned media URL and leaves signed URLs', () => {
    const base = 'https://cdn.example/vertexidea/dev'
    expect(
      unsignedObjectKeyFromMediaUrl(
        base,
        `${base}/templates/video/V043.webp`,
      ),
    ).toBe('templates/video/V043.webp')
    expect(
      unsignedObjectKeyFromMediaUrl(
        `${base}/`,
        `${base}/aicgy/image/${encodeURIComponent('平底鞋')}/s1/1.thumb.webp`,
      ),
    ).toBe('aicgy/image/平底鞋/s1/1.thumb.webp')
    expect(
      unsignedObjectKeyFromMediaUrl(
        base,
        `${base}/templates/video/V043.webp?X-Amz-Signature=abc`,
      ),
    ).toBeNull()
    expect(
      unsignedObjectKeyFromMediaUrl(base, 'https://other.example/a.webp'),
    ).toBeNull()
    expect(unsignedObjectKeyFromMediaUrl(base, '/mock/a.webp')).toBeNull()
  })

  it('recovers a key when dev and prod share a host with no path prefix', () => {
    expect(
      unsignedObjectKeyFromMediaUrl(
        'https://media.example',
        'https://media.example/templates/video/V001.webp',
      ),
    ).toBe('templates/video/V001.webp')
    expect(
      unsignedObjectKeyFromMediaUrl(
        'https://media.example/',
        'https://media.example/templates/video/V001.mp4',
      ),
    ).toBe('templates/video/V001.mp4')
  })
})

describe('catalog sign window', () => {
  it('aligns signing time to a 7-day window and keeps the cache header constant', () => {
    const windowMs = CATALOG_SIGN_WINDOW_SEC * 1000
    const t0 = 1_700_000_000_000
    const start = Math.floor(t0 / windowMs) * windowMs
    expect(catalogSignWindow(t0).signingDate.getTime()).toBe(start)
    expect(catalogSignWindow(start + windowMs - 1).signingDate.getTime()).toBe(
      start,
    )
    expect(catalogSignWindow(start + windowMs).signingDate.getTime()).toBe(
      start + windowMs,
    )
    expect(catalogSignWindow(t0).expiresInSec).toBe(CATALOG_SIGN_WINDOW_SEC)
    expect(CATALOG_SIGNED_CACHE_CONTROL).toBe('private, max-age=604800')
  })
})
