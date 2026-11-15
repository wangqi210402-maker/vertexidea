/**
 * Session warm cache helpers for 商品套图 left-pane products.
 */

import {
  readCatalogCache,
  writeCatalogCache,
  type WorkspaceProductsCache,
} from '../../models/catalogCache'
import type { ProductPick, ScenePick } from './types'

export function readWorkspaceProductsCache(): {
  products: ProductPick[]
  categories: string[]
  halfStale: boolean
  stale: boolean
} | null {
  const hit = readCatalogCache<WorkspaceProductsCache>('workspace-products')
  if (!hit) return null
  return {
    products: hit.data.products as ProductPick[],
    categories:
      hit.data.categories.length > 0 ? hit.data.categories : ['all'],
    halfStale: hit.halfStale,
    stale: hit.stale,
  }
}

export function writeWorkspaceProductsCache(
  products: ProductPick[],
  categories: string[],
): void {
  writeCatalogCache<WorkspaceProductsCache>('workspace-products', {
    products,
    categories,
  })
}

/**
 * Run product + scene fetches with progressive callbacks.
 * Products resolve independently of scenes (no batch-apply stall).
 */
export async function progressiveWorkspaceCatalogLoad(input: {
  loadProducts: () => Promise<{
    products: ProductPick[]
    categories: string[]
  } | null>
  loadScenes: () => Promise<ScenePick[] | null>
  onProducts: (products: ProductPick[], categories: string[]) => void
  onScenes: (scenes: ScenePick[]) => void
}): Promise<{ productError: unknown | null; sceneError: unknown | null }> {
  let productError: unknown | null = null
  let sceneError: unknown | null = null

  const productsP = input.loadProducts().then(
    (data) => {
      if (data) input.onProducts(data.products, data.categories)
    },
    (err: unknown) => {
      productError = err
    },
  )
  const scenesP = input.loadScenes().then(
    (data) => {
      if (data) input.onScenes(data)
    },
    (err: unknown) => {
      sceneError = err
    },
  )
  await Promise.all([productsP, scenesP])
  return { productError, sceneError }
}
