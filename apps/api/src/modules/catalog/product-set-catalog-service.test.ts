import { describe, expect, it } from 'vitest'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { ProductSetCatalogService } from './product-set-catalog-service.js'

function mockStore(index: unknown): ObjectStorePort & { signed: string[] } {
  const signed: string[] = []
  const store: ObjectStorePort & { signed: string[] } = {
    signed,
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
      return `https://signed.example/${encodeURIComponent(key)}`
    },
    async presignPut() {
      throw new Error('not used')
    },
  }
  return store
}

const INDEX = {
  groups: ['平底鞋'],
  sets: [
    {
      id: 's1',
      group: '平底鞋',
      name: '套图1',
      count: 2,
      coverKey: 'cover.webp',
      scenes: [
        {
          name: 'a',
          thumbKey: 'a.thumb.webp',
          imageKey: 'a.jpg',
        },
        {
          name: 'b',
          thumbKey: 'b.thumb.webp',
          imageKey: 'b.jpg',
        },
      ],
    },
  ],
}

describe('ProductSetCatalogService.get', () => {
  it('preview signs cover + thumbs only', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, 900)
    const detail = await svc.get('平底鞋', 's1', { preview: true })
    expect(detail.scenes).toHaveLength(2)
    expect(detail.scenes[0]!.imageUrl).toBeNull()
    expect(detail.scenes[0]!.thumbUrl).toContain('a.thumb.webp')
    expect(store.signed.filter((k) => k.endsWith('.jpg'))).toEqual([])
    expect(store.signed).toContain('cover.webp')
    expect(store.signed).toContain('a.thumb.webp')
    expect(store.signed).toContain('b.thumb.webp')
  })

  it('full get signs thumb and image in parallel per scene', async () => {
    const store = mockStore(INDEX)
    const svc = new ProductSetCatalogService(store, 900)
    const detail = await svc.get('平底鞋', 's1')
    expect(detail.scenes[0]!.imageUrl).toBeTruthy()
    expect(detail.scenes[0]!.thumbUrl).toBeTruthy()
    expect(store.signed).toContain('a.jpg')
    expect(store.signed).toContain('b.jpg')
  })
})
