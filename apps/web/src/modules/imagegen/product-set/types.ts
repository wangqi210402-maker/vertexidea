/**
 * Product-set workspace domain shapes.
 * Wire DTOs map into these via `apiProductSetPort`.
 */

export type ProductPick = {
  id: string
  name: string
  /** Preview URL (signed or blob). */
  url: string
  sku?: string | null
  /** Brand / category folder key (shore `category`). */
  category?: string | null
  coverObjectKey?: string | null
  /**
   * Asset count under this SKU product.
   * Matrix still counts 1 product × N effects; generate sends all asset URLs.
   */
  assetCount?: number
  /** Library products are removable via DELETE /products. */
  removable?: boolean
}

export type ScenePick = {
  id: string
  name: string
  thumbUrl: string
  /** Full scene / effect image. */
  imageUrl: string
  /**
   * 类目 filter key — e.g. 平底鞋 / 短靴（aicgy group or private ImageSetGroup.name）.
   * NOT the BrandFolderGrid outer folder (that is `folderKey`).
   * 素材库 assets are intentionally excluded from this picker.
   */
  category?: string | null
  /**
   * Outer folder for the picker — one 套图 pack (e.g. 平底鞋06S8J4 with N images).
   * Falls back to `category` when unset (session-local uploads).
   */
  folderKey?: string | null
  /** Catalog set id when this scene belongs to a product-set / image-set pack. */
  setId?: string | null
  /**
   * True when this row is a 套图 pack stub (cover only).
   * Real scenes load on enter / select via getSet / fetchImageSet.
   */
  packStub?: boolean
  /** Declared image count for pack stubs (caption); real scenes default to 1. */
  sceneCount?: number
  /** Legacy field — unused after 上传套图 cutover (packs are not deletable here). */
  assetId?: string | null
  /** Full / original object key — jobs + download authority. */
  objectKey?: string | null
  /** Thumb object key for grid SignedMediaImg (may equal objectKey). */
  thumbObjectKey?: string | null
  removable?: boolean
}

/** BrandFolderGrid key for effect side: 套图 folder, not 类目. */
export function sceneFolderKey(scene: ScenePick): string {
  const folder = (scene.folderKey ?? '').trim()
  if (folder) return folder
  const category = (scene.category ?? '').trim()
  return category || '未分组'
}

/** Folder caption count — pack stubs use sceneCount. */
export function sceneFolderItemCount(scene: ScenePick): number {
  if (scene.packStub) return Math.max(1, scene.sceneCount ?? 1)
  return Math.max(1, scene.sceneCount ?? 1)
}

export type SceneSetSummary = {
  id: string
  group: string
  name: string
  count: number
  coverUrl: string
}

export type SceneSetDetail = SceneSetSummary & {
  scenes: ScenePick[]
}

export type ProductSetResolution = '1K' | '2K' | '4K'

export type ProductSetGenerateGroup = {
  productIds: string[]
  /** Selected effect / scene ids within this group. */
  sceneIds: string[]
  products: ProductPick[]
  scenes: ScenePick[]
}

export type ProductSetGenerateRequest = {
  groups: ProductSetGenerateGroup[]
  resolution: ProductSetResolution
  note?: string | null
  /** Catalog quote for vertex.replace — UI estimate only; server bills. */
  pointsPerJob: number
}

export type ProductSetGenerateResult = {
  /** Batch parent job id (task-center row). */
  jobId: string
  /** `[jobId]` — kept for callers that still iterate ids. */
  jobIds: string[]
  /** Matrix cell count (= unit children under the batch). */
  unitCount: number
  estimatedPoints: number
  chargedPoints: number
  message: string
}

/**
 * Horizontal tab row fits this many groups; above it, compact prev/dropdown/next switcher.
 */
export const PRODUCT_SET_GROUP_TAB_LIMIT = 6

/** One repeatable「第 N 组」block in the workspace (UI state). */
export type ProductSetWorkGroup = {
  id: string
  productCategory: string
  productQuery: string
  effectCategory: string
  effectQuery: string
  selectedProductIds: string[]
  selectedSceneIds: string[]
  localProducts: ProductPick[]
  localScenes: ScenePick[]
}
