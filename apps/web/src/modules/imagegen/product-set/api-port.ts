/**
 * Real ProductSetPort — products / aicgy + private image-set catalog / effectgen jobs.
 * No local success invention: every mutation hits `/api/v0`.
 */

import {
  VERTEX_REPLACE_CODE,
  countProductSetMatrixJobs,
  displayFullUrl,
  displayCompactThumbUrl,
  collectSourceLabels,
  getVertexProduct,
  quoteProductTier,
  type EffectgenJobInput,
  type ImageSetDetail,
  type ImageSetListResponse,
  type ProductSetDetail,
  type ProductSetListResponse,
} from '@vertexidea/shared'
import { buildReplaceBatchItems } from '../composer/build-replace-batch'
import { fetchCatalogProducts } from '../../../api/catalog'
import { ApiClientError } from '../../../api/client'
import { createJobBatch } from '../../../api/jobs'
import {
  deleteProducts,
  fetchImageSet,
  fetchImageSetGroups,
  fetchImageSets,
  fetchProductCategories,
  fetchProductDetail,
  fetchProductSet,
  fetchProductSets,
  fetchProducts,
} from '../../../api/resources'
import { getSessionToken } from '../../../auth/session'
import {
  imageSetDetailCacheKey,
  productSetDetailCacheKey,
  readCatalogCache,
  readCatalogDetail,
  writeCatalogCache,
  writeCatalogDetail,
  type ImageSetsCache,
  type ProductSetsCache,
} from '../../models/catalogCache'
import { productToPick } from './mappers'
import {
  imageSetDetailToCachedScenes,
  imageSetListToStubs,
  productSetDetailToScenes,
  productSetListToStubs,
  sceneNeedsFullImageUrl,
} from './scene-catalog-cache'
import type { ProductSetPort } from './port'
import type {
  ProductPick,
  ProductSetGenerateRequest,
  ScenePick,
  SceneSetDetail,
  SceneSetSummary,
} from './types'

const REPLACE = getVertexProduct(VERTEX_REPLACE_CODE)!

function requireToken(): string {
  const token = getSessionToken()
  if (!token) throw new Error('请先登录')
  return token
}

function filterByQuery<
  T extends {
    name: string
    sku?: string | null
    category?: string | null
    folderKey?: string | null
  },
>(
  rows: T[],
  query?: { category?: string; q?: string },
  categoryOf: (row: T) => string | null | undefined = (r) => r.category,
): T[] {
  let out = rows
  const cat = query?.category
  if (cat && cat !== 'all') {
    out = out.filter((r) => (categoryOf(r) ?? '') === cat)
  }
  const q = query?.q?.trim().toLowerCase()
  if (q) {
    out = out.filter((r) => {
      const sku = (r.sku ?? '').toLowerCase()
      const folder = (r.folderKey ?? '').toLowerCase()
      return (
        r.name.toLowerCase().includes(q) ||
        sku.includes(q) ||
        folder.includes(q)
      )
    })
  }
  return out
}

/** Shared in-flight full product-set list — avoids double sign storm with categories. */
let productSetsFlight: Promise<ProductSetListResponse> | null = null

function fetchProductSetsShared(
  token: string | null | undefined,
): Promise<ProductSetListResponse> {
  if (!productSetsFlight) {
    productSetsFlight = fetchProductSets(token)
      .then((list) => {
        writeCatalogCache('product-sets', list)
        return list
      })
      .finally(() => {
        productSetsFlight = null
      })
  }
  return productSetsFlight
}

let imageSetsFlight: Promise<ImageSetListResponse> | null = null

function fetchImageSetsShared(token: string): Promise<ImageSetListResponse> {
  if (!imageSetsFlight) {
    imageSetsFlight = fetchImageSets(token)
      .then((list) => {
        writeCatalogCache('image-sets', list)
        return list
      })
      .finally(() => {
        imageSetsFlight = null
      })
  }
  return imageSetsFlight
}

/**
 * Fast path for folder overview: one stub per 套图 (cover only).
 * Reuses shared catalogCache with MediaPicker / useProductSetWall.
 */
async function loadCatalogSetStubs(
  token: string | null | undefined,
  groupFilter?: string,
  opts: { force?: boolean } = {},
): Promise<ScenePick[]> {
  const fullList = !groupFilter
  const hit = fullList ? readCatalogCache<ProductSetsCache>('product-sets') : null
  if (hit && !opts.force && !hit.stale && !hit.halfStale) {
    return productSetListToStubs(hit.data, groupFilter)
  }
  // Filtered views: prefer filtering a warm full-list cache over a second sign storm.
  if (!fullList && !opts.force) {
    const fullHit = readCatalogCache<ProductSetsCache>('product-sets')
    if (fullHit && !fullHit.stale && !fullHit.halfStale) {
      return productSetListToStubs(fullHit.data, groupFilter)
    }
  }
  const list = fullList
    ? await fetchProductSetsShared(token)
    : await fetchProductSets(token, {
        group: groupFilter && groupFilter !== 'all' ? groupFilter : undefined,
      })
  return productSetListToStubs(list, groupFilter)
}

function revalidateProductSetDetail(
  token: string | null | undefined,
  group: string,
  setId: string,
  detailKey: string,
  preview: boolean,
): void {
  void fetchProductSet(token, group, setId, { preview })
    .then((detail) => {
      writeCatalogDetail(detailKey, detail)
    })
    .catch(() => {
      /* keep warm paint; next expand retries */
    })
}

/** Expand one aicgy 套图 pack into real selectable scenes (signed URLs). */
export async function loadProductSetScenes(
  token: string | null | undefined,
  group: string,
  setId: string,
  opts: { force?: boolean; preview?: boolean } = {},
): Promise<ScenePick[]> {
  const preview = opts.preview !== false
  const detailKey = productSetDetailCacheKey(group, setId)
  const hit = readCatalogDetail<ProductSetDetail>(detailKey)
  if (hit && !opts.force) {
    const leaves = productSetDetailToScenes(hit.data)
    if (hit.stale || hit.halfStale) {
      revalidateProductSetDetail(token, group, setId, detailKey, preview)
    }
    return leaves
  }
  const detail = await fetchProductSet(token, group, setId, { preview })
  writeCatalogDetail(detailKey, detail)
  return productSetDetailToScenes(detail)
}

/** Private template-center image sets as pack stubs (cover only). */
async function loadPrivateImageSetStubs(
  token: string,
  groupFilter?: string,
  opts: { force?: boolean } = {},
): Promise<ScenePick[]> {
  const fullList = !groupFilter
  const hit = fullList ? readCatalogCache<ImageSetsCache>('image-sets') : null
  if (hit && !opts.force && !hit.stale && !hit.halfStale) {
    return imageSetListToStubs(hit.data, groupFilter)
  }
  if (!fullList && !opts.force) {
    const fullHit = readCatalogCache<ImageSetsCache>('image-sets')
    if (fullHit && !fullHit.stale && !fullHit.halfStale) {
      return imageSetListToStubs(fullHit.data, groupFilter)
    }
  }
  const list = await fetchImageSetsShared(token)
  return imageSetListToStubs(list, groupFilter)
}

function revalidateImageSetDetail(token: string, setId: string, detailKey: string): void {
  void fetchImageSet(token, setId)
    .then((detail) => {
      writeCatalogDetail(detailKey, detail)
    })
    .catch(() => {})
}

/** Expand one private image set into selectable scenes (signed URLs). */
export async function loadImageSetScenes(
  token: string,
  setId: string,
  opts: { force?: boolean } = {},
): Promise<ScenePick[]> {
  const detailKey = imageSetDetailCacheKey(setId)
  const hit = readCatalogDetail<ImageSetDetail>(detailKey)
  if (hit && !opts.force) {
    const leaves = imageSetDetailToCachedScenes(hit.data)
    if (hit.stale || hit.halfStale) {
      revalidateImageSetDetail(token, setId, detailKey)
    }
    return leaves
  }
  const detail = await fetchImageSet(token, setId)
  writeCatalogDetail(detailKey, detail)
  return imageSetDetailToCachedScenes(detail)
}

/** @internal test helper — whether a warm detail hit would paint without network. */
export function hasWarmProductSetDetail(group: string, setId: string): boolean {
  return Boolean(readCatalogDetail(productSetDetailCacheKey(group, setId)))
}

type ResolvedProductMedia = {
  urls: string[]
  objectKeys: (string | null)[]
}

async function resolveProductMedia(
  token: string,
  product: ProductPick,
): Promise<ResolvedProductMedia> {
  const detail = await fetchProductDetail(token, product.id)
  const urls: string[] = []
  const objectKeys: (string | null)[] = []
  for (const a of detail.assets) {
    const url = displayFullUrl({
      imageUrl: a.url,
      url: a.url,
      thumbUrl: a.thumbUrl,
    })
    if (!url) continue
    urls.push(url)
    objectKeys.push(a.objectKey?.trim() || null)
  }
  if (urls.length > 0) return { urls, objectKeys }
  // Last resort: picker preview URL (cover may already be thumb-only).
  const fallback = displayFullUrl({ url: product.url })
  if (fallback) {
    return {
      urls: [fallback],
      objectKeys: [product.coverObjectKey?.trim() || null],
    }
  }
  throw new Error(`商品「${product.name}」没有可用素材图`)
}

/**
 * Preview expands omit imageUrl; re-fetch full detail once per pack before jobs.
 */
async function hydrateFullSceneUrls(
  token: string,
  scenes: ScenePick[],
): Promise<ScenePick[]> {
  const need = scenes.filter(sceneNeedsFullImageUrl)
  if (need.length === 0) return scenes

  const packs = new Map<string, { group: string; setId: string }>()
  for (const s of need) {
    const group = String(s.category ?? '').trim()
    const setId = String(s.setId ?? '').trim()
    if (!group || !setId) continue
    packs.set(`${group}/${setId}`, { group, setId })
  }

  const byId = new Map<string, ScenePick>()
  await Promise.all(
    [...packs.values()].map(async ({ group, setId }) => {
      const detail = await fetchProductSet(token, group, setId, {
        preview: false,
      })
      writeCatalogDetail(productSetDetailCacheKey(group, setId), detail)
      for (const leaf of productSetDetailToScenes(detail)) {
        byId.set(leaf.id, leaf)
      }
    }),
  )

  return scenes.map((s) => byId.get(s.id) ?? s)
}

function sceneCategoriesFromCaches(
  token: string | null,
): string[] | null {
  const pub = readCatalogCache<ProductSetsCache>('product-sets')
  if (!pub || pub.stale) return null
  const names = new Set<string>(pub.data.groups)
  if (token) {
    const priv = readCatalogCache<ImageSetsCache>('image-sets')
    if (priv && !priv.stale) {
      for (const g of priv.data.groups) names.add(g.name)
      for (const s of priv.data.sets) {
        const n = s.group.trim()
        if (n) names.add(n)
      }
    } else if (token) {
      // Authed but private cache missing — still usable with public groups.
    }
  }
  return ['all', ...names]
}

export const apiProductSetPort: ProductSetPort = {
  async listProducts(query) {
    const token = getSessionToken()
    // Tenant product library — guest sees none (A12).
    if (!token) return []
    const page = await fetchProducts(token, {
      category: query?.category === 'all' ? undefined : query?.category,
      q: query?.q || undefined,
      pageSize: 100,
    })
    return page.items.map(productToPick).filter((p) => Boolean(p.url))
  },

  async listSceneCatalog(query) {
    const token = getSessionToken()
    const cat = query?.category
    const groupFilter = cat && cat !== 'all' ? cat : undefined
    // Guest: aicgy only. Authed: aicgy ∪ private image sets. Never invent empty on aicgy fail.
    const settled = await Promise.allSettled([
      loadCatalogSetStubs(token, groupFilter),
      token
        ? loadPrivateImageSetStubs(token, groupFilter)
        : Promise.resolve([] as ScenePick[]),
    ])
    const [aicgyR, privateR] = settled
    const scenes: ScenePick[] = []
    const errors: unknown[] = []
    if (aicgyR.status === 'fulfilled') scenes.push(...aicgyR.value)
    else errors.push(aicgyR.reason)
    if (privateR.status === 'fulfilled') scenes.push(...privateR.value)
    else if (token) errors.push(privateR.reason)
    if (errors.length > 0 && scenes.length === 0) {
      const msg = errors
        .map((e) => (e instanceof Error ? e.message : '加载效果图目录失败'))
        .join('；')
      throw errors[0] instanceof Error ? errors[0] : new Error(msg)
    }
    return filterByQuery(scenes, query)
  },

  async listProductCategories() {
    const token = getSessionToken()
    if (!token) return ['all']
    const { items } = await fetchProductCategories(token)
    return ['all', ...items.map((c) => c.name)]
  },

  async listSceneCategories() {
    try {
      const token = getSessionToken()
      const cached = sceneCategoriesFromCaches(token)
      if (cached) return cached

      const [aicgy, privateGroups] = await Promise.all([
        fetchProductSetsShared(token).catch(() => ({
          groups: [] as string[],
          sets: [],
        })),
        token
          ? fetchImageSetGroups(token).catch(() => ({
              items: [] as { name: string }[],
            }))
          : Promise.resolve({ items: [] as { name: string }[] }),
      ])
      const names = new Set<string>([
        ...aicgy.groups,
        ...privateGroups.items.map((g) => g.name),
      ])
      return ['all', ...names]
    } catch {
      // Catalog index may be absent in local/dev — keep workspace usable.
      return ['all']
    }
  },

  async listSets(query) {
    const token = getSessionToken()
    const data = await fetchProductSets(token, query)
    const sets: SceneSetSummary[] = data.sets.map((s) => ({
      id: s.id,
      group: s.group,
      name: s.name,
      count: s.count,
      coverUrl: displayCompactThumbUrl({ coverUrl: s.coverUrl }) ?? '',
    }))
    return { groups: data.groups, sets }
  },

  async getSet(group, id) {
    const token = requireToken()
    const scenes = await loadProductSetScenes(token, group, id, {
      preview: true,
    })
    const detailKey = productSetDetailCacheKey(group, id)
    const cached = readCatalogDetail<ProductSetDetail>(detailKey)
    const detail = cached?.data
    const out: SceneSetDetail = {
      id: detail?.id ?? id,
      group: detail?.group ?? group,
      name: detail?.name ?? id,
      count: detail?.count ?? scenes.length,
      coverUrl:
        displayCompactThumbUrl({ coverUrl: detail?.coverUrl }) ??
        scenes[0]?.thumbUrl ??
        '',
      scenes,
    }
    return out
  },

  async deleteProduct(id) {
    const token = requireToken()
    await deleteProducts(token, { ids: [id] }, crypto.randomUUID())
  },

  async deleteScene(_scene) {
    // Effect catalog is aicgy + private image-set packs — manage deletes in 模板中心.
    throw new Error('套图包场景不可删除')
  },

  async quoteReplacePoints(resolution?: string) {
    try {
      const token = requireToken()
      const { items } = await fetchCatalogProducts(token)
      const hit = items.find((p) => p.code === VERTEX_REPLACE_CODE)
      if (!hit) return REPLACE.defaultPoints
      return (
        quoteProductTier({
          code: VERTEX_REPLACE_CODE,
          points: hit.points,
          tiers: hit.tiers,
          resolution: resolution ?? REPLACE.locks.defaultResolution,
        })?.points ?? REPLACE.defaultPoints
      )
    } catch {
      return REPLACE.defaultPoints
    }
  },

  async generate(req) {
    const token = requireToken()
    const jobCount = countProductSetMatrixJobs({
      groups: req.groups.map((g) => ({
        productCount: g.products.length,
        effectCount: g.scenes.length,
      })),
    })
    if (jobCount < 1) {
      throw new Error('请至少在一组中同时选择商品与效果图')
    }

    // Same order as expandProductSetMatrix (per group: product × scenes).
    const productMediaCache = new Map<string, ResolvedProductMedia>()
    const items: Array<{ input: EffectgenJobInput }> = []

    for (const g of req.groups) {
      const hydrated = await hydrateFullSceneUrls(token, g.scenes)
      const effectUrls: string[] = []
      const effectObjectKeys: (string | null)[] = []
      for (const scene of hydrated) {
        const effectUrl = displayFullUrl({
          imageUrl: scene.imageUrl,
          thumbUrl: scene.thumbUrl,
        })
        if (!effectUrl) {
          throw new Error(`效果图「${scene.name}」缺少可用地址`)
        }
        effectUrls.push(effectUrl)
        effectObjectKeys.push(scene.objectKey?.trim() || null)
      }
      if (effectUrls.length < 1 || g.products.length < 1) continue

      for (const product of g.products) {
        let productMedia = productMediaCache.get(product.id)
        if (!productMedia) {
          productMedia = await resolveProductMedia(token, product)
          productMediaCache.set(product.id, productMedia)
        }
        const sourceLabels = collectSourceLabels([
          { brand: product.category, sku: product.sku },
        ])
        items.push(
          ...buildReplaceBatchItems({
            effectUrls,
            effectObjectKeys,
            productImageUrls: productMedia.urls,
            productImageObjectKeys: productMedia.objectKeys,
            resolution: req.resolution,
            ratio: REPLACE.locks.ratio,
            sourceLabels: sourceLabels ?? undefined,
            feature: REPLACE.pipeline.feature as EffectgenJobInput['feature'],
          }),
        )
      }
    }

    const note = req.note?.trim()
    const estimatedPoints = req.pointsPerJob * jobCount

    try {
      const job = await createJobBatch(
        token,
        {
          module: REPLACE.pipeline.module,
          feature: REPLACE.pipeline.feature,
          items,
          meta: note ? { note } : undefined,
        },
        crypto.randomUUID(),
      )
      const unitCount = job.expectedOutputCount || items.length
      return {
        jobId: job.id,
        jobIds: [job.id],
        unitCount,
        estimatedPoints,
        chargedPoints: job.costPoints,
        message: `已排队 1 个批次任务（${unitCount} 张）· 预留 ${job.costPoints} 积分（成功后结算，失败退回）${note ? ` · ${note}` : ''}`,
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : '创建批次任务失败'
      throw err instanceof Error ? err : new Error(msg)
    }
  },
}
