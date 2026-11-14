/**
 * Real ProductSetPort — products / aicgy + private image-set catalog / effectgen jobs.
 * No local success invention: every mutation hits `/api/v0`.
 */

import {
  VERTEX_REPLACE_CODE,
  countProductSetMatrixJobs,
  displayFullUrl,
  displayThumbUrl,
  expandProductSetMatrix,
  collectSourceLabels,
  getVertexProduct,
  type EffectgenJobInput,
} from '@vertexidea/shared'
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
  imageSetDetailToScenes,
  imageSetToPackStub,
  productToPick,
} from './mappers'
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

function catalogSetFolderKey(set: { id: string; name: string }): string {
  const name = set.name.trim()
  return name || set.id
}

function catalogSceneId(
  group: string,
  setId: string,
  name: string,
  index: number,
): string {
  // Include index so duplicate/empty names in a pack cannot collapse to one id.
  return `set:${group}/${setId}/${index}:${name || 'scene'}`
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

/**
 * Fast path for folder overview: one stub per 套图 (cover only).
 * Previously fetched every set detail + signed every scene URL on page enter
 * (80+ HTTP round-trips) — that is why 商品套图 felt frozen.
 */
async function loadCatalogSetStubs(
  token: string | null | undefined,
  groupFilter?: string,
): Promise<ScenePick[]> {
  const list = await fetchProductSets(token, {
    group: groupFilter && groupFilter !== 'all' ? groupFilter : undefined,
  })
  return list.sets.map((s) => {
    const folderKey = catalogSetFolderKey(s)
    const cover = displayThumbUrl({ coverUrl: s.coverUrl }) ?? ''
    return {
      id: `setpack:${s.group}/${s.id}`,
      name: s.name,
      thumbUrl: cover,
      imageUrl: cover,
      category: s.group,
      folderKey,
      setId: s.id,
      sceneCount: Math.max(1, s.count),
      packStub: true,
      assetId: null,
      objectKey: null,
      removable: false,
    } satisfies ScenePick
  })
}

/** Expand one aicgy 套图 pack into real selectable scenes (signed URLs). */
export async function loadProductSetScenes(
  token: string | null | undefined,
  group: string,
  setId: string,
): Promise<ScenePick[]> {
  const detail = await fetchProductSet(token, group, setId)
  const folderKey = catalogSetFolderKey(detail)
  const scenes: ScenePick[] = []
  detail.scenes.forEach((sc, index) => {
    const imageUrl = displayFullUrl({
      imageUrl: sc.imageUrl,
      thumbUrl: sc.thumbUrl,
    })
    if (!imageUrl) return
    const thumb =
      displayThumbUrl({
        thumbUrl: sc.thumbUrl,
        imageUrl: sc.imageUrl,
      }) ?? imageUrl
    const objectKey =
      String(sc.imageKey ?? '').trim() ||
      String(sc.thumbKey ?? '').trim() ||
      null
    scenes.push({
      id: catalogSceneId(detail.group, detail.id, sc.name, index),
      name: sc.name,
      thumbUrl: thumb,
      imageUrl,
      category: detail.group,
      folderKey,
      setId: detail.id,
      sceneCount: 1,
      packStub: false,
      assetId: null,
      objectKey,
      removable: false,
    })
  })
  return scenes
}

/** Private template-center image sets as pack stubs (cover only). */
async function loadPrivateImageSetStubs(
  token: string,
  groupFilter?: string,
): Promise<ScenePick[]> {
  const list = await fetchImageSets(token)
  let sets = list.sets
  if (groupFilter && groupFilter !== 'all') {
    sets = sets.filter((s) => s.group === groupFilter)
  }
  return sets.map(imageSetToPackStub)
}

/** Expand one private image set into selectable scenes (signed URLs). */
export async function loadImageSetScenes(
  token: string,
  setId: string,
): Promise<ScenePick[]> {
  const detail = await fetchImageSet(token, setId)
  return imageSetDetailToScenes(detail)
}

async function resolveProductUrls(
  token: string,
  product: ProductPick,
): Promise<string[]> {
  const detail = await fetchProductDetail(token, product.id)
  const urls = detail.assets
    .map((a) =>
      displayFullUrl({ imageUrl: a.url, url: a.url, thumbUrl: a.thumbUrl }),
    )
    .filter((u): u is string => Boolean(u))
  if (urls.length > 0) return urls
  // Last resort: picker preview URL (cover may already be thumb-only).
  const fallback = displayFullUrl({ url: product.url })
  if (fallback) return [fallback]
  throw new Error(`商品「${product.name}」没有可用素材图`)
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
      const [aicgy, privateGroups] = await Promise.all([
        fetchProductSets(token).catch(() => ({ groups: [] as string[] })),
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
      coverUrl: displayThumbUrl({ coverUrl: s.coverUrl }) ?? '',
    }))
    return { groups: data.groups, sets }
  },

  async getSet(group, id) {
    const token = requireToken()
    const detail = await fetchProductSet(token, group, id)
    const folderKey = catalogSetFolderKey(detail)
    const scenes: ScenePick[] = detail.scenes.flatMap((sc, index) => {
      const imageUrl = displayFullUrl({
        imageUrl: sc.imageUrl,
        thumbUrl: sc.thumbUrl,
      })
      if (!imageUrl) return []
      const thumb =
        displayThumbUrl({
          thumbUrl: sc.thumbUrl,
          imageUrl: sc.imageUrl,
        }) ?? imageUrl
      return [
        {
          id: catalogSceneId(detail.group, detail.id, sc.name, index),
          name: sc.name,
          thumbUrl: thumb,
          imageUrl,
          category: detail.group,
          folderKey,
          setId: detail.id,
          removable: false,
        },
      ]
    })
    const out: SceneSetDetail = {
      id: detail.id,
      group: detail.group,
      name: detail.name,
      count: detail.count,
      coverUrl: displayThumbUrl({ coverUrl: detail.coverUrl }) ?? '',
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

  async quoteReplacePoints() {
    try {
      const token = requireToken()
      const { items } = await fetchCatalogProducts(token)
      const hit = items.find((p) => p.code === VERTEX_REPLACE_CODE)
      return hit?.points ?? REPLACE.defaultPoints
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

    const pairs = expandProductSetMatrix(
      req.groups.map((g) => ({
        products: g.products,
        scenes: g.scenes,
      })),
    )

    const productUrlCache = new Map<string, string[]>()
    const items: Array<{ input: EffectgenJobInput }> = []

    for (const pair of pairs) {
      const { product, scene } = pair
      let productUrls = productUrlCache.get(product.id)
      if (!productUrls) {
        productUrls = await resolveProductUrls(token, product)
        productUrlCache.set(product.id, productUrls)
      }
      const effectUrl = displayFullUrl({
        imageUrl: scene.imageUrl,
        thumbUrl: scene.thumbUrl,
      })
      if (!effectUrl) {
        throw new Error(`效果图「${scene.name}」缺少可用地址`)
      }

      const sourceLabels = collectSourceLabels([
        { brand: product.category, sku: product.sku },
      ])
      items.push({
        input: {
          feature: REPLACE.pipeline.feature as EffectgenJobInput['feature'],
          effectImageUrls: [effectUrl],
          productImageUrls: productUrls,
          resolution: req.resolution,
          ratio: REPLACE.locks.ratio,
          ...(sourceLabels ? { sourceLabels } : {}),
        },
      })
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
