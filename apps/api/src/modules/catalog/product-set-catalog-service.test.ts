import { describe, expect, it } from 'vitest'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { CATALOG_SIGN_WINDOW_SEC } from './catalog-media-url.js'
import { ProductSetCatalogService } from './product-set-catalog-service.js'

type WindowOpts = {
  signingDate: Date
  expiresInSec: number
  cacheControl: string
}

function mockStore(index: unknown): ObjectStorePort & {
  signed: string[]
  windowed: Array<{ key: string; opts: WindowOpts }>
} {
  const signed: string[] = []
  const windowed: Array<{ key: string; opts: WindowOpts }> = []
  const store: ObjectStorePort & {
    signed: string[]
    windowed: Array<{ key: string; opts: WindowOpts }>
  } = {
    signed,
    windowed,
    async ensureBucket() {},
    async probe() {},
    async put() {
      throw new Error('not used')
    },
    async getObject(key: string) {
      if (key !== 'aicgy/image/index.json') throw new Error('missing')
      return {
        body: Buffer.from(JSON.stringify(index), 'utf8'),
        contentType: 'application/json',
      }
    },
    async getSignedUrl(key: string) {
      signed.push(key)
      return `https://signed.example/${encodeURIComponent(key)}?X-Amz-Expires=900`
    },
    async getWindowedSignedUrl(key: string, opts: WindowOpts) {
      windowed.push({ key, opts })
      return `https://signed.example/${encodeURIComponent(key)}?X-Amz-Expires=${opts.expiresInSec}`
    },
    async presignPut() {
      throw new Error('not used')
    },
  }
  return store
}

const COVER = 'aicgy/image/平底鞋/s1/1.thumb.webp'
const THUMB_A = 'aicgy/image/平底鞋/s1/a.thumb.webp'
const THUMB_B = 'aicgy/image/平底鞋/s1/b.thumb.webp'
const IMAGE_A = 'aicgy/image/平底鞋/s1/a.jpg'
const IMAGE_B = 'aicgy/image/平底鞋/s1/b.jpg'

const INDEX = {
  groups: ['平底鞋'],
  sets: [
    {
      id: 's1',
      group: '平底鞋',
      name: '套图1',
      count: 2,
      coverKey: COVER,
      scenes: [
        { name: 'a', thumbKey: THUMB_A, imageKey: IMAGE_A },
        { name: 'b', thumbKey: THUMB_B, imageKey: IMAGE_B },
      ],
    },
  ],
}

const PUBLIC_BASE = 'https://cdn.example/vertexidea/dev'

function publicUrl(key: string): string {
  return `${PUBLIC_BASE}/${key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`
}

describe('ProductSetCatalogService.get', () => {
  it('preview uses a stable public URL for cover and thumbs only', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, PUBLIC_BASE)
    const detail = await svc.get('平底鞋', 's1', { preview: true })
    expect(detail.coverUrl).toBe(publicUrl(COVER))
    expect(detail.scenes).toHaveLength(2)
    expect(detail.scenes[0]!.imageUrl).toBeNull()
    expect(detail.scenes[0]!.thumbUrl).toBe(publicUrl(THUMB_A))
    expect(detail.scenes[0]!.thumbUrl).not.toContain('X-Amz-')
    expect(store.signed).toEqual([])
    expect(store.windowed).toEqual([])
  })

  it('full get publishes the original on the same stable URL', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, PUBLIC_BASE)
    const detail = await svc.get('平底鞋', 's1')
    expect(detail.scenes[0]!.imageUrl).toBe(publicUrl(IMAGE_A))
    expect(detail.scenes[0]!.thumbUrl).toBe(publicUrl(THUMB_A))
    expect(store.signed).toEqual([])
    expect(store.windowed).toEqual([])
  })

  it('without a public base, signs once per object on the 7-day window', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, null)
    const detail = await svc.get('平底鞋', 's1', { preview: true })
    expect(detail.scenes[0]!.thumbUrl).toContain('X-Amz-Expires=604800')
    expect(store.signed).toEqual([])
    expect(store.windowed.map((row) => row.key).sort()).toEqual(
      [COVER, THUMB_A, THUMB_B].sort(),
    )
    const windowMs = CATALOG_SIGN_WINDOW_SEC * 1000
    for (const row of store.windowed) {
      expect(row.opts.expiresInSec).toBe(CATALOG_SIGN_WINDOW_SEC)
      expect(row.opts.cacheControl).toBe('private, max-age=604800')
      expect(row.opts.signingDate.getTime() % windowMs).toBe(0)
    }
    expect(store.windowed[0]!.opts.signingDate.getTime()).toBe(
      store.windowed[1]!.opts.signingDate.getTime(),
    )
  })
})

describe('ProductSetCatalogService.list', () => {
  it('returns the same public cover for every list call', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, PUBLIC_BASE)
    const first = await svc.list({})
    const second = await svc.list({})
    expect(first.sets[0]!.coverUrl).toBe(publicUrl(COVER))
    expect(second.sets[0]!.coverUrl).toBe(first.sets[0]!.coverUrl)
    expect(store.signed).toEqual([])
    expect(store.windowed).toEqual([])
  })
})
