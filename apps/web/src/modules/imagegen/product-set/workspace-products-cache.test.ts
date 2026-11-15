import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  invalidateCatalogCache,
  readCatalogCache,
  writeCatalogCache,
  type WorkspaceProductsCache,
} from '../../models/catalogCache.js'
import type { ProductPick, ScenePick } from './types.js'
import {
  progressiveWorkspaceCatalogLoad,
  readWorkspaceProductsCache,
  writeWorkspaceProductsCache,
} from './workspace-products-cache.js'

const SAMPLE: ProductPick[] = [
  {
    id: 'p1',
    name: '鞋A',
    url: 'https://cdn.example/a.webp',
    sku: 'SKU-A',
    category: '平底鞋',
    coverObjectKey: 'tenants/t/products/p1/cover.webp',
    assetCount: 2,
    removable: true,
  },
]

describe('workspace-products cache', () => {
  beforeEach(() => {
    invalidateCatalogCache('workspace-products')
  })

  it('write/read roundtrip for workspace-products', () => {
    writeWorkspaceProductsCache(SAMPLE, ['all', '平底鞋'])
    const hit = readWorkspaceProductsCache()
    assert.ok(hit)
    assert.equal(hit.stale, false)
    assert.equal(hit.products.length, 1)
    assert.equal(hit.products[0]!.id, 'p1')
    assert.equal(hit.products[0]!.coverObjectKey, SAMPLE[0]!.coverObjectKey)
    assert.deepEqual(hit.categories, ['all', '平底鞋'])

    const raw = readCatalogCache<WorkspaceProductsCache>('workspace-products')
    assert.ok(raw)
    assert.equal(raw.data.products[0]!.name, '鞋A')
  })

  it('invalidate clears workspace-products', () => {
    writeCatalogCache<WorkspaceProductsCache>('workspace-products', {
      products: SAMPLE,
      categories: ['all'],
    })
    invalidateCatalogCache('workspace-products')
    assert.equal(readWorkspaceProductsCache(), null)
  })
})

describe('progressiveWorkspaceCatalogLoad', () => {
  it('applies products before a delayed scenes promise settles', async () => {
    const order: string[] = []
    let resolveScenes!: (v: ScenePick[]) => void
    const scenesDeferred = new Promise<ScenePick[]>((resolve) => {
      resolveScenes = resolve
    })

    const products: ProductPick[] = [
      {
        id: 'fast',
        name: '快商品',
        url: 'https://cdn.example/fast.webp',
      },
    ]

    const loadPromise = progressiveWorkspaceCatalogLoad({
      loadProducts: async () => {
        order.push('products-fetch')
        return { products, categories: ['all'] }
      },
      loadScenes: async () => {
        order.push('scenes-start')
        return scenesDeferred
      },
      onProducts: (p) => {
        order.push(`products-apply:${p.length}`)
      },
      onScenes: (s) => {
        order.push(`scenes-apply:${s.length}`)
      },
    })

    // Let microtasks run so products settle while scenes stay pending.
    await Promise.resolve()
    await Promise.resolve()

    assert.ok(order.includes('products-apply:1'))
    assert.ok(!order.includes('scenes-apply:0'))
    assert.ok(order.indexOf('products-apply:1') < order.length)

    resolveScenes([])
    const { productError, sceneError } = await loadPromise
    assert.equal(productError, null)
    assert.equal(sceneError, null)
    assert.ok(order.includes('scenes-apply:0'))
    assert.ok(
      order.indexOf('products-apply:1') < order.indexOf('scenes-apply:0'),
    )
  })
})
