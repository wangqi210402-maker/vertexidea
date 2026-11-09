/**
 * Product-set data port — UI depends only on this surface.
 * Production default: `apiProductSetPort` (catalog + products + effectgen jobs).
 */

import type {
  ProductPick,
  ProductSetGenerateRequest,
  ProductSetGenerateResult,
  ScenePick,
  SceneSetDetail,
  SceneSetSummary,
} from './types'

export type ProductSetPort = {
  listProducts(query?: {
    category?: string
    q?: string
  }): Promise<ProductPick[]>
  listSceneCatalog(query?: {
    category?: string
    q?: string
  }): Promise<ScenePick[]>
  listProductCategories(): Promise<string[]>
  listSceneCategories(): Promise<string[]>
  listSets(query?: { group?: string; q?: string }): Promise<{
    groups: string[]
    sets: SceneSetSummary[]
  }>
  getSet(group: string, id: string): Promise<SceneSetDetail>
  /** Upload one product image → product library row. */
  uploadProduct(file: File): Promise<ProductPick>
  /** Upload one effect image → media library asset. */
  uploadScene(file: File): Promise<ScenePick>
  deleteProduct(id: string): Promise<void>
  deleteScene(scene: ScenePick): Promise<void>
  /**
   * Expand groups into product × effect effectgen jobs.
   * Each job bills as vertex.replace (server authority).
   */
  generate(req: ProductSetGenerateRequest): Promise<ProductSetGenerateResult>
  /** Catalog quote for vertex.replace points (fallback to defaultPoints). */
  quoteReplacePoints(): Promise<number>
}
