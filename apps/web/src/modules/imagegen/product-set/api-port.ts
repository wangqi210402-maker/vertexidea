/**
 * Real ProductSetPort — products / assets / product-set catalog / effectgen jobs.
 * No local success invention: every mutation hits `/api/v0`.
 */

import {
  VERTEX_REPLACE_CODE,
  countProductSetMatrixJobs,
  expandProductSetMatrix,
  getVertexProduct,
  type EffectgenJobInput,
} from '@vertexidea/shared'
import { fetchCatalogProducts } from '../../../api/catalog'
import { ApiClientError } from '../../../api/client'
import { createJob } from '../../../api/jobs'
import {
  createAsset,
  createProduct,
  deleteAsset,
  deleteProducts,
  fetchProductCategories,
  fetchProductDetail,
  fetchProductSet,
  fetchProductSets,
  fetchProducts,
} from '../../../api/resources'
import { uploadFileWithProgress } from '../../../api/upload'
import { getSessionToken } from '../../../auth/session'
import type { ProductSetPort } from './port'
import type {
  ProductPick,
  ProductSetGenerateRequest,
  ScenePick,
  SceneSetDetail,
  SceneSetSummary,
} from './types'

const ASSET_SCENE_CATEGORY = '素材库'
const REPLACE = getVertexProduct(VERTEX_REPLACE_CODE)!

function requireToken(): string {
  const token = getSessionToken()
  if (!token) throw new Error('请先登录')
  return token
}

function productToPick(p: {
  id: string
  name: string
  coverUrl?: string | null
  sku?: string | null
  category?: string | null
  coverObjectKey?: string | null
  assetCount?: number
  assets?: readonly unknown[]
}): ProductPick {
  const assetCount = Math.max(
    1,
    p.assetCount ?? p.assets?.length ?? 1,
  )
  return {
    id: p.id,
    name: p.name,
    url: p.coverUrl ?? '',
    sku: p.sku ?? null,
    category: p.category ?? null,
    coverObjectKey: p.coverObjectKey ?? null,
    assetCount,
    removable: true,
  }
}

function assetToScene(a: {
  id: string
  name: string
  url: string
  objectKey?: string | null
  tags?: string[]
}): ScenePick {
  const category = a.tags?.[0] || ASSET_SCENE_CATEGORY
  return {
    id: `asset:${a.id}`,
    name: a.name,
    thumbUrl: a.url,
    imageUrl: a.url,
    // Uploaded assets live under 素材库 类目; folder = same bucket (singles).
    category,
    folderKey: category,
    setId: null,
    assetId: a.id,
    objectKey: a.objectKey ?? null,
    removable: true,
  }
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
  token: string,
  groupFilter?: string,
): Promise<ScenePick[]> {
  const list = await fetchProductSets(token, {
    group: groupFilter && groupFilter !== 'all' ? groupFilter : undefined,
  })
  return list.sets.map((s) => {
    const folderKey = catalogSetFolderKey(s)
    const cover = s.coverUrl ?? ''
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

/** Expand one 套图 pack into real selectable scenes (signed URLs). */
export async function loadProductSetScenes(
  token: string,
  group: string,
  setId: string,
): Promise<ScenePick[]> {
  const detail = await fetchProductSet(token, group, setId)
  const folderKey = catalogSetFolderKey(detail)
  const scenes: ScenePick[] = []
  detail.scenes.forEach((sc, index) => {
    const imageUrl = sc.imageUrl || sc.thumbUrl
    if (!imageUrl) return
    scenes.push({
      id: catalogSceneId(detail.group, detail.id, sc.name, index),
      name: sc.name,
      thumbUrl: sc.thumbUrl || imageUrl,
      imageUrl,
      category: detail.group,
      folderKey,
      setId: detail.id,
      sceneCount: 1,
      packStub: false,
      assetId: null,
      objectKey: null,
      removable: false,
    })
  })
  return scenes
}

async function resolveProductUrls(
  token: string,
  product: ProductPick,
): Promise<string[]> {
  const detail = await fetchProductDetail(token, product.id)
  const urls = detail.assets
    .map((a) => a.url)
    .filter((u): u is string => Boolean(u))
  if (urls.length > 0) return urls
  if (product.url) return [product.url]
  throw new Error(`商品「${product.name}」没有可用素材图`)
}

export const apiProductSetPort: ProductSetPort = {
  async listProducts(query) {
    const token = requireToken()
    const page = await fetchProducts(token, {
      category: query?.category === 'all' ? undefined : query?.category,
      q: query?.q || undefined,
      pageSize: 100,
    })
    return page.items.map(productToPick).filter((p) => Boolean(p.url))
  },

  async listSceneCatalog(query) {
    const token = requireToken()
    const cat = query?.category
    // Product-set 效果图侧只展示套图包（aicgy catalog），不混入素材库 assets。
    // 素材库删除/管理请走「素材库」模块；此前合并 assets 会导致「素材库」文件夹与删除 Internal error。
    if (cat === ASSET_SCENE_CATEGORY) return []
    const catalogScenes = await loadCatalogSetStubs(
      token,
      cat && cat !== 'all' ? cat : undefined,
    ).catch(() => [] as ScenePick[])
    return filterByQuery(catalogScenes, query)
  },

  async listProductCategories() {
    const token = requireToken()
    const { items } = await fetchProductCategories(token)
    return ['all', ...items.map((c) => c.name)]
  },

  async listSceneCategories() {
    try {
      const token = requireToken()
      const list = await fetchProductSets(token)
      return ['all', ...list.groups]
    } catch {
      // Catalog index may be absent in local/dev — keep workspace usable.
      return ['all']
    }
  },

  async listSets(query) {
    const token = requireToken()
    const data = await fetchProductSets(token, query)
    const sets: SceneSetSummary[] = data.sets.map((s) => ({
      id: s.id,
      group: s.group,
      name: s.name,
      count: s.count,
      coverUrl: s.coverUrl ?? '',
    }))
    return { groups: data.groups, sets }
  },

  async getSet(group, id) {
    const token = requireToken()
    const detail = await fetchProductSet(token, group, id)
    const folderKey = catalogSetFolderKey(detail)
    const scenes: ScenePick[] = detail.scenes.map((sc, index) => {
      const imageUrl = sc.imageUrl || sc.thumbUrl
      return {
        id: catalogSceneId(detail.group, detail.id, sc.name, index),
        name: sc.name,
        thumbUrl: sc.thumbUrl || imageUrl,
        imageUrl,
        category: detail.group,
        folderKey,
        setId: detail.id,
        removable: false,
      }
    })
    const out: SceneSetDetail = {
      id: detail.id,
      group: detail.group,
      name: detail.name,
      count: detail.count,
      coverUrl: detail.coverUrl ?? '',
      scenes,
    }
    return out
  },

  async uploadProduct(file) {
    if (!file.type.startsWith('image/')) {
      throw new Error('请选择图片文件')
    }
    const token = requireToken()
    const base = file.name.replace(/\.[^.]+$/, '') || '本地商品'
    const { key } = await uploadFileWithProgress(token, file, 'image')
    const created = await createProduct(
      token,
      {
        name: base,
        sku: base,
        category: '本地上传',
        assets: [
          {
            objectKey: key,
            label: base,
            angle: 'other',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        tags: [],
      },
      crypto.randomUUID(),
    )
    return productToPick(created)
  },

  async uploadScene(file) {
    if (!file.type.startsWith('image/')) {
      throw new Error('请选择图片文件')
    }
    const token = requireToken()
    const base = file.name.replace(/\.[^.]+$/, '') || '本地效果图'
    const { key, contentType, sizeBytes } = await uploadFileWithProgress(
      token,
      file,
      'image',
    )
    // Persist for job URLs, but do not surface under 素材库 in this picker —
    // uploaded picks stay on the work group's localScenes only.
    const asset = await createAsset(
      token,
      {
        name: base,
        kind: 'image',
        mimeType: contentType || file.type || 'image/jpeg',
        sizeBytes,
        objectKey: key,
        tags: ['商品套图上传'],
      },
      crypto.randomUUID(),
    )
    const pick = assetToScene(asset)
    return {
      ...pick,
      category: '本地上传',
      folderKey: '本地上传',
      removable: true,
    }
  },

  async deleteProduct(id) {
    const token = requireToken()
    await deleteProducts(token, { ids: [id] }, crypto.randomUUID())
  },

  async deleteScene(scene) {
    if (!scene.assetId) {
      throw new Error('套图包场景不可删除')
    }
    const token = requireToken()
    await deleteAsset(token, scene.assetId, crypto.randomUUID())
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

    if (jobCount > 10) {
      throw new Error(
        `一次最多提交 10 个进行中任务（当前矩阵 ${jobCount} 个）。请减少商品或效果图后再提交。`,
      )
    }

    const productUrlCache = new Map<string, string[]>()
    const jobIds: string[] = []
    let chargedPoints = 0
    const batchKey = crypto.randomUUID()

    for (let i = 0; i < pairs.length; i++) {
      const { product, scene } = pairs[i]!
      let productUrls = productUrlCache.get(product.id)
      if (!productUrls) {
        productUrls = await resolveProductUrls(token, product)
        productUrlCache.set(product.id, productUrls)
      }
      if (!scene.imageUrl) {
        throw new Error(`效果图「${scene.name}」缺少可用地址`)
      }

      const input: EffectgenJobInput = {
        feature: REPLACE.pipeline.feature as EffectgenJobInput['feature'],
        effectImageUrls: [scene.imageUrl],
        productImageUrls: productUrls,
        resolution: req.resolution,
        ratio: REPLACE.locks.ratio,
      }

      try {
        const job = await createJob(
          token,
          {
            module: REPLACE.pipeline.module,
            feature: REPLACE.pipeline.feature,
            input,
          },
          `${batchKey}-${i}`,
        )
        jobIds.push(job.id)
        chargedPoints += job.costPoints
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : '创建任务失败'
        if (jobIds.length > 0) {
          throw new Error(
            `矩阵提交中断：已排队 ${jobIds.length}/${pairs.length} 个任务（预留 ${chargedPoints} 积分），后续失败：${msg}`,
          )
        }
        throw err instanceof Error ? err : new Error(msg)
      }
    }

    const estimatedPoints = req.pointsPerJob * jobCount
    const note = req.note?.trim()
    return {
      jobIds,
      estimatedPoints,
      chargedPoints,
      message: `已排队 ${jobIds.length} 个顶点替换任务 · 预留 ${chargedPoints} 积分（成功后结算，失败退回）${note ? ` · ${note}` : ''}`,
    }
  },
}
