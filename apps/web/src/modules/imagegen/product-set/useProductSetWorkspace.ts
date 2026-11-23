import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  VERTEX_REPLACE_CODE,
  countProductSetMatrixJobs,
  displayFullUrl,
  getVertexProduct,
  type ImageSetDetail,
  type ProductDetail,
} from '@vertexidea/shared'
import { fetchProductDetail } from '../../../api/resources'
import { useAuth } from '../../../auth/AuthContext'
import { getSessionToken } from '../../../auth/session'
import { useRechargePromptOptional } from '../../../shell/recharge-prompt/RechargePrompt'
import {
  RECOVERING_MESSAGE,
  createAutoRecoverLoad,
  isTransientError,
} from '../../../lib/auto-recover-load'
import { useJobsQueueOptional } from '../../../shell/jobs-queue/JobsQueueContext'
import { useMediaDownload } from '../../../shell/media-transfer'
import {
  imageSetDetailCacheKey,
  invalidateCatalogCache,
  readCatalogCache,
  readCatalogDetail,
  writeCatalogDetail,
  type ImageSetsCache,
  type ProductSetsCache,
} from '../../models/catalogCache'
import {
  apiProductSetPort,
  hasWarmProductSetDetail,
  loadImageSetScenes,
  loadProductSetScenes,
} from './api-port'
import { applyFolderSelection } from './folder-grid'
import {
  imageSetDetailToScenes,
  parseImageSetPackStubId,
  productDetailToPick,
} from './mappers'
import type { ProductSetPort } from './port'
import {
  mergeSceneCatalogStubs,
  warmSceneStubsFromCaches,
} from './scene-catalog-cache'
import type {
  ProductPick,
  ProductSetResolution,
  ProductSetWorkGroup,
  ScenePick,
} from './types'
import { sceneFolderKey } from './types'
import {
  readWorkspaceProductsCache,
  writeWorkspaceProductsCache,
} from './workspace-products-cache'

function readWarmSceneStubs(): ScenePick[] {
  const productSets = readCatalogCache<ProductSetsCache>('product-sets')
  const token = getSessionToken()
  const imageSets = token
    ? readCatalogCache<ImageSetsCache>('image-sets')
    : null
  return warmSceneStubsFromCaches({
    productSets: productSets && !productSets.stale ? productSets.data : null,
    imageSets: imageSets && !imageSets.stale ? imageSets.data : null,
  })
}

function warmSceneCategories(stubs: ScenePick[]): string[] {
  const names = new Set<string>()
  for (const s of stubs) {
    const c = (s.category ?? '').trim()
    if (c) names.add(c)
  }
  return ['all', ...names]
}

function readWarmWorkspaceProducts(): {
  products: ProductPick[]
  categories: string[]
  halfStale: boolean
} | null {
  if (!getSessionToken()) return null
  const hit = readWorkspaceProductsCache()
  if (!hit || hit.stale) return null
  return {
    products: hit.products,
    categories: hit.categories,
    halfStale: hit.halfStale,
  }
}

const REPLACE = getVertexProduct(VERTEX_REPLACE_CODE)!

export type ProductSetWorkspaceState = {
  workGroups: ProductSetWorkGroup[]
  activeGroupId: string
  productCategories: string[]
  sceneCategories: string[]
  resolution: ProductSetResolution
  pending: boolean
  /**
   * Full two-pane chrome blocked — neither products nor scenes can paint yet
   * (no warm cache and network still pending).
   */
  catalogLoading: boolean
  /** Left-pane products fetch in flight (decoupled from scene catalog). */
  productsLoading: boolean
  /** Expanding a 套图 pack (enter folder / select folder). */
  sceneFolderLoading: boolean
  error: string | null
  ok: string | null
  estimatedPoints: number
  matrixJobCount: number
  pointsPerJob: number
  canGenerate: boolean
  setResolution: (v: ProductSetResolution) => void
  setActiveGroup: (id: string) => void
  goPrevGroup: () => void
  goNextGroup: () => void
  addGroup: () => void
  removeGroup: (id: string) => void
  setGroupProductCategory: (groupId: string, v: string) => void
  setGroupProductQuery: (groupId: string, v: string) => void
  setGroupEffectCategory: (groupId: string, v: string) => void
  setGroupEffectQuery: (groupId: string, v: string) => void
  productsForGroup: (groupId: string) => ProductPick[]
  scenesForGroup: (groupId: string) => ScenePick[]
  toggleGroupProduct: (groupId: string, id: string) => void
  toggleGroupScene: (groupId: string, id: string) => void
  /** Shore folder multi-select: select/deselect all ids in a category folder. */
  selectGroupProducts: (
    groupId: string,
    ids: string[],
    selected: boolean,
  ) => void
  selectGroupScenes: (
    groupId: string,
    ids: string[],
    selected: boolean,
  ) => void
  /** Lazy-load real scenes when entering a 套图 folder. */
  ensureSceneFolderLoaded: (folderKey: string) => Promise<void>
  clearGroupProducts: (groupId: string) => void
  clearGroupScenes: (groupId: string) => void
  ingestCreatedProduct: (groupId: string, product: ProductDetail) => void
  ingestCreatedImageSet: (groupId: string, set: ImageSetDetail) => void
  removeGroupProduct: (groupId: string, id: string) => void
  removeGroupScene: (groupId: string, id: string) => void
  removeGroupProducts: (groupId: string, ids: string[]) => void
  removeGroupScenes: (groupId: string, ids: string[]) => void
  downloadProductsByIds: (groupId: string, ids: string[]) => Promise<void>
  downloadScenesByIds: (groupId: string, ids: string[]) => Promise<void>
  generate: () => Promise<void>
  refreshCatalog: () => Promise<void>
}

function newGroup(): ProductSetWorkGroup {
  return {
    id: `grp-${crypto.randomUUID()}`,
    productCategory: 'all',
    productQuery: '',
    effectCategory: 'all',
    effectQuery: '',
    selectedProductIds: [],
    selectedSceneIds: [],
    localProducts: [],
    localScenes: [],
  }
}

function filterLocal<
  T extends {
    name: string
    sku?: string | null
    category?: string | null
    folderKey?: string | null
  },
>(rows: T[], query: { category: string; q: string }): T[] {
  let out = rows
  if (query.category && query.category !== 'all') {
    out = out.filter((r) => (r.category ?? '') === query.category)
  }
  const q = query.q.trim().toLowerCase()
  if (q) {
    out = out.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.sku ?? '').toLowerCase().includes(q) ||
        (r.folderKey ?? '').toLowerCase().includes(q),
    )
  }
  return out
}

/**
 * Workspace controller — API authority via ProductSetPort (default apiProductSetPort).
 */
export function useProductSetWorkspace(
  port: ProductSetPort = apiProductSetPort,
): ProductSetWorkspaceState {
  const { download } = useMediaDownload()
  const jobsQueue = useJobsQueueOptional()
  const { user } = useAuth()
  const recharge = useRechargePromptOptional()
  const [workGroups, setWorkGroups] = useState<ProductSetWorkGroup[]>(() => {
    const first = newGroup()
    return [first]
  })
  const [activeGroupId, setActiveGroupId] = useState(() => workGroups[0]!.id)
  const [resolution, setResolution] = useState<ProductSetResolution>(
    REPLACE.locks.defaultResolution,
  )
  const [pending, setPending] = useState(false)
  const [catalogScenes, setCatalogScenes] = useState<ScenePick[]>(() =>
    readWarmSceneStubs(),
  )
  const [catalogProducts, setCatalogProducts] = useState<ProductPick[]>(() => {
    const warm = readWarmWorkspaceProducts()
    return warm?.products ?? []
  })
  const [productCategories, setProductCategories] = useState<string[]>(() => {
    const warm = readWarmWorkspaceProducts()
    return warm?.categories ?? ['all']
  })
  const [productsLoading, setProductsLoading] = useState(() => {
    if (!getSessionToken()) return false
    return readWarmWorkspaceProducts() == null
  })
  const [catalogLoading, setCatalogLoading] = useState(() => {
    const hasScenes = readWarmSceneStubs().length > 0
    const hasProducts = readWarmWorkspaceProducts() != null
    return !hasScenes && !hasProducts
  })
  const [sceneFolderLoading, setSceneFolderLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [sceneCategories, setSceneCategories] = useState<string[]>(() => {
    const warm = readWarmSceneStubs()
    return warm.length > 0 ? warmSceneCategories(warm) : ['all']
  })
  const [pointsPerJob, setPointsPerJob] = useState(REPLACE.defaultPoints)
  const [catalogTick, setCatalogTick] = useState(0)

  const catalogRecoverRef = useRef<ReturnType<
    typeof createAutoRecoverLoad
  > | null>(null)
  const hasSceneDataRef = useRef(false)
  hasSceneDataRef.current = catalogScenes.length > 0
  const hasProductDataRef = useRef(false)
  hasProductDataRef.current =
    catalogProducts.length > 0 || readWarmWorkspaceProducts() != null

  const refreshCatalogCore = useCallback(async (force = false) => {
    const pubHit = readCatalogCache<ProductSetsCache>('product-sets')
    const token = getSessionToken()
    const privHit = token
      ? readCatalogCache<ImageSetsCache>('image-sets')
      : null
    const sceneListsFresh =
      Boolean(pubHit && !pubHit.stale && !pubHit.halfStale) &&
      (!token || Boolean(privHit && !privHit.stale && !privHit.halfStale))
    const paintedScenes = hasSceneDataRef.current
    const skipSceneNetwork = !force && sceneListsFresh && paintedScenes

    const prodHit = token ? readWorkspaceProductsCache() : null
    const productsWarm = Boolean(prodHit && !prodHit.stale)
    const skipProducts =
      !force && Boolean(prodHit && !prodHit.stale && !prodHit.halfStale)

    const canPaint =
      paintedScenes || hasProductDataRef.current || productsWarm
    if (!canPaint) setCatalogLoading(true)

    if (token && !skipProducts) setProductsLoading(true)
    if (!token) {
      setCatalogProducts([])
      setProductCategories(['all'])
      setProductsLoading(false)
      hasProductDataRef.current = false
    }

    const hardErrors: unknown[] = []
    const markReady = () => setCatalogLoading(false)

    const productsTask = (async () => {
      if (!token) {
        markReady()
        return
      }
      if (skipProducts) {
        hasProductDataRef.current = true
        setProductsLoading(false)
        markReady()
        return
      }
      try {
        const [products, categories] = await Promise.all([
          port.listProducts(),
          port.listProductCategories(),
        ])
        setCatalogProducts(products)
        setProductCategories(categories)
        writeWorkspaceProductsCache(products, categories)
        hasProductDataRef.current = true
        setCatalogTick((n) => n + 1)
        markReady()
      } catch (err) {
        hardErrors.push(err)
      } finally {
        setProductsLoading(false)
      }
    })()

    const scenesTask = (async () => {
      if (skipSceneNetwork) {
        markReady()
        return
      }
      try {
        const [scenes, cats] = await Promise.all([
          port.listSceneCatalog(),
          port.listSceneCategories(),
        ])
        if (scenes) {
          setCatalogScenes((prev) => mergeSceneCatalogStubs(scenes, prev))
          if (scenes.length > 0) hasSceneDataRef.current = true
        }
        if (cats) setSceneCategories(cats)
        setCatalogTick((n) => n + 1)
        markReady()
      } catch (err) {
        hardErrors.push(err)
      }
    })()

    await Promise.all([productsTask, scenesTask])
    setCatalogLoading(false)

    if (hardErrors.length > 0) {
      const first = hardErrors[0]
      throw first instanceof Error
        ? first
        : new Error(
            hardErrors
              .map((e) => (e instanceof Error ? e.message : '加载失败'))
              .join('；'),
          )
    }
    setError(null)
  }, [port])

  useEffect(() => {
    let cancelled = false
    if (!getSessionToken()) {
      setPointsPerJob(REPLACE.defaultPoints)
      return
    }
    void port
      .quoteReplacePoints(resolution)
      .then((pts) => {
        if (!cancelled) setPointsPerJob(pts)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [port, resolution, catalogTick])

  const refreshCatalogCoreRef = useRef(refreshCatalogCore)
  refreshCatalogCoreRef.current = refreshCatalogCore

  const refreshCatalog = useCallback(async () => {
    try {
      await refreshCatalogCore(true)
    } catch (err) {
      if (!isTransientError(err)) {
        setError(err instanceof Error ? err.message : '加载目录失败')
      }
    }
  }, [refreshCatalogCore])

  useEffect(() => {
    const controller = createAutoRecoverLoad({
      load: () => refreshCatalogCoreRef.current(false),
      onDegradedChange: (degraded) => {
        if (degraded) setError(RECOVERING_MESSAGE)
        else
          setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    catalogRecoverRef.current = controller
    void controller.run().catch((err) => {
      setError(err instanceof Error ? err.message : '加载目录失败')
    })
    return () => {
      controller.dispose()
      catalogRecoverRef.current = null
    }
  }, [])

  const expandPackStub = useCallback(
    async (stub: ScenePick): Promise<ScenePick[]> => {
      if (!stub.packStub) return [stub]

      const folder = sceneFolderKey(stub)
      const existing = catalogScenes.filter(
        (s) => sceneFolderKey(s) === folder && !s.packStub,
      )
      if (existing.length > 0) return existing

      const token = getSessionToken()
      const privateSetId =
        parseImageSetPackStubId(stub.id) ??
        (stub.id.startsWith('imgset:') ? (stub.setId ?? '').trim() : '')

      let scenes: ScenePick[]
      if (privateSetId) {
        // Private image sets — action requires login (A12).
        if (!token) throw new Error('请先登录')
        scenes = await loadImageSetScenes(token, privateSetId)
      } else {
        // aicgy public pack — guest-readable.
        let group = (stub.category ?? '').trim()
        let setId = (stub.setId ?? '').trim()
        if (!group || !setId) {
          const m = /^setpack:([^/]+)\/(.+)$/.exec(stub.id)
          if (m) {
            group = group || m[1]!
            setId = setId || m[2]!
          }
        }
        if (!group || !setId) return [stub]
        scenes = await loadProductSetScenes(token, group, setId, {
          preview: true,
        })
      }

      if (scenes.length === 0) {
        throw new Error(`套图「${stub.name}」没有可用图片`)
      }
      const normalized = scenes.map((s) =>
        sceneFolderKey(s) === folder ? s : { ...s, folderKey: folder },
      )
      // Keep stub in its original overview slot. Appending `[...rest, stub]`
      // previously moved the pack to the end — looked like the card「丢失」.
      setCatalogScenes((prev) => {
        const withoutLeaves = prev.filter(
          (s) => !(sceneFolderKey(s) === folder && !s.packStub),
        )
        const hasStub = withoutLeaves.some(
          (s) => s.packStub && sceneFolderKey(s) === folder,
        )
        const withStub = hasStub ? withoutLeaves : [...withoutLeaves, stub]
        return [...withStub, ...normalized]
      })
      setCatalogTick((n) => n + 1)
      return normalized
    },
    [catalogScenes],
  )

  const ensureSceneFolderLoaded = useCallback(
    async (folderKey: string) => {
      const stub = catalogScenes.find(
        (s) => s.packStub && sceneFolderKey(s) === folderKey,
      )
      if (!stub) return
      const existingLeaves = catalogScenes.some(
        (s) => sceneFolderKey(s) === folderKey && !s.packStub,
      )
      const privateSetId =
        parseImageSetPackStubId(stub.id) ??
        (stub.id.startsWith('imgset:') ? (stub.setId ?? '').trim() : '')
      let warmDetail = false
      if (privateSetId) {
        warmDetail = Boolean(
          readCatalogDetail(imageSetDetailCacheKey(privateSetId)),
        )
      } else {
        let group = (stub.category ?? '').trim()
        let setId = (stub.setId ?? '').trim()
        if (!group || !setId) {
          const m = /^setpack:([^/]+)\/(.+)$/.exec(stub.id)
          if (m) {
            group = group || m[1]!
            setId = setId || m[2]!
          }
        }
        warmDetail = Boolean(group && setId && hasWarmProductSetDetail(group, setId))
      }
      const showSkeleton = !existingLeaves && !warmDetail
      if (showSkeleton) setSceneFolderLoading(true)
      setError(null)
      try {
        await expandPackStub(stub)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载套图失败')
      } finally {
        if (showSkeleton) setSceneFolderLoading(false)
      }
    },
    [catalogScenes, expandPackStub],
  )

  /** Expand pack stubs to every child scene id; pass-through for real scenes. */
  const resolveSelectableSceneIds = useCallback(
    async (ids: string[]): Promise<string[]> => {
      const out: string[] = []
      // Read latest catalog via functional find each iteration after expands.
      let catalog = catalogScenes
      for (const id of ids) {
        const row =
          catalog.find((s) => s.id === id) ??
          workGroups.flatMap((g) => g.localScenes).find((s) => s.id === id)
        if (row?.packStub) {
          const scenes = await expandPackStub(row)
          catalog = [
            ...catalog.filter((s) => sceneFolderKey(s) !== sceneFolderKey(row)),
            ...scenes,
          ]
          out.push(...scenes.map((s) => s.id))
        } else if (row) {
          out.push(id)
        }
      }
      return [...new Set(out)]
    },
    [catalogScenes, workGroups, expandPackStub],
  )

  useEffect(() => {
    if (workGroups.some((g) => g.id === activeGroupId)) return
    setActiveGroupId(workGroups[0]?.id ?? '')
  }, [workGroups, activeGroupId])

  const patchGroup = useCallback(
    (groupId: string, patch: Partial<ProductSetWorkGroup>) => {
      setWorkGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
      )
      setOk(null)
    },
    [],
  )

  const setActiveGroup = useCallback((id: string) => {
    setActiveGroupId(id)
  }, [])

  const goAdjacentGroup = useCallback(
    (delta: -1 | 1) => {
      const idx = workGroups.findIndex((g) => g.id === activeGroupId)
      if (idx < 0) return
      const nextIdx = idx + delta
      if (nextIdx < 0 || nextIdx >= workGroups.length) return
      setActiveGroupId(workGroups[nextIdx]!.id)
    },
    [workGroups, activeGroupId],
  )

  const goPrevGroup = useCallback(() => goAdjacentGroup(-1), [goAdjacentGroup])
  const goNextGroup = useCallback(() => goAdjacentGroup(1), [goAdjacentGroup])

  const addGroup = useCallback(() => {
    const created = newGroup()
    setWorkGroups((prev) => [...prev, created])
    setActiveGroupId(created.id)
    setOk(null)
  }, [])

  const removeGroup = useCallback((id: string) => {
    setWorkGroups((prev) => {
      if (prev.length <= 1) return prev
      const idx = prev.findIndex((g) => g.id === id)
      const next = prev.filter((g) => g.id !== id)
      setActiveGroupId((active) => {
        if (active !== id) return active
        const fallback = next[Math.min(idx, next.length - 1)] ?? next[0]
        return fallback?.id ?? active
      })
      return next
    })
    setOk(null)
  }, [])

  const productsForGroup = useCallback(
    (groupId: string): ProductPick[] => {
      void catalogTick
      const group = workGroups.find((g) => g.id === groupId)
      if (!group) return []
      const merged = [
        ...group.localProducts,
        ...catalogProducts.filter(
          (p) => !group.localProducts.some((lp) => lp.id === p.id),
        ),
      ]
      return filterLocal(merged, {
        category: group.productCategory,
        q: group.productQuery,
      })
    },
    [workGroups, catalogProducts, catalogTick],
  )

  const scenesForGroup = useCallback(
    (groupId: string): ScenePick[] => {
      void catalogTick
      const group = workGroups.find((g) => g.id === groupId)
      if (!group) return []
      const merged = [
        ...group.localScenes,
        ...catalogScenes.filter(
          (s) => !group.localScenes.some((ls) => ls.id === s.id),
        ),
      ]
      return filterLocal(merged, {
        category: group.effectCategory,
        q: group.effectQuery,
      })
    },
    [workGroups, catalogScenes, catalogTick],
  )

  const toggleGroupProduct = (groupId: string, id: string) => {
    setWorkGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        const has = g.selectedProductIds.includes(id)
        const selectedProductIds = has
          ? g.selectedProductIds.filter((x) => x !== id)
          : [...g.selectedProductIds, id]
        return { ...g, selectedProductIds }
      }),
    )
    setOk(null)
  }

  const toggleGroupScene = (groupId: string, id: string) => {
    setWorkGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        const has = g.selectedSceneIds.includes(id)
        const selectedSceneIds = has
          ? g.selectedSceneIds.filter((x) => x !== id)
          : [...g.selectedSceneIds, id]
        return { ...g, selectedSceneIds }
      }),
    )
    setOk(null)
  }

  const selectGroupProducts = (
    groupId: string,
    ids: string[],
    selected: boolean,
  ) => {
    setWorkGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              selectedProductIds: applyFolderSelection(
                g.selectedProductIds,
                ids,
                selected,
              ),
            }
          : g,
      ),
    )
    setOk(null)
  }

  const selectGroupScenes = (
    groupId: string,
    ids: string[],
    selected: boolean,
  ) => {
    void (async () => {
      setOk(null)
      if (!selected) {
        const dropFolders = new Set(
          ids
            .map(
              (id) =>
                catalogScenes.find((s) => s.id === id) ??
                workGroups
                  .flatMap((g) => g.localScenes)
                  .find((s) => s.id === id),
            )
            .filter(Boolean)
            .map((s) => sceneFolderKey(s!)),
        )
        setWorkGroups((prev) =>
          prev.map((g) => {
            if (g.id !== groupId) return g
            const next = g.selectedSceneIds.filter((sid) => {
              const row =
                catalogScenes.find((s) => s.id === sid) ??
                g.localScenes.find((s) => s.id === sid)
              if (!row) return !ids.includes(sid)
              return !dropFolders.has(sceneFolderKey(row)) && !ids.includes(sid)
            })
            return { ...g, selectedSceneIds: next }
          }),
        )
        return
      }
      // Parent tick → expand every pack stub to all children, then select them.
      const needsExpand = ids.some((id) =>
        Boolean(catalogScenes.find((s) => s.id === id)?.packStub),
      )
      if (needsExpand) setSceneFolderLoading(true)
      try {
        const resolved = await resolveSelectableSceneIds(ids)
        if (resolved.length === 0) {
          setError('该套图没有可选择的效果图')
          return
        }
        const requestFolders = new Set(
          ids
            .map((id) => catalogScenes.find((s) => s.id === id))
            .filter(Boolean)
            .map((s) => sceneFolderKey(s!)),
        )
        setWorkGroups((prev) =>
          prev.map((g) => {
            if (g.id !== groupId) return g
            // Replace any prior selection in those folders with the full leaf set.
            const kept = g.selectedSceneIds.filter((sid) => {
              if (ids.includes(sid) || resolved.includes(sid)) return false
              const row =
                catalogScenes.find((s) => s.id === sid) ??
                g.localScenes.find((s) => s.id === sid)
              if (!row) return true
              if (row.packStub) return false
              return !requestFolders.has(sceneFolderKey(row))
            })
            return {
              ...g,
              selectedSceneIds: [...new Set([...kept, ...resolved])],
            }
          }),
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : '选择套图失败')
      } finally {
        if (needsExpand) setSceneFolderLoading(false)
      }
    })()
  }

  const clearGroupProducts = (groupId: string) => {
    patchGroup(groupId, { selectedProductIds: [] })
  }

  const clearGroupScenes = (groupId: string) => {
    patchGroup(groupId, { selectedSceneIds: [] })
  }

  const ingestCreatedProduct = (groupId: string, product: ProductDetail) => {
    const pick = productDetailToPick(product)
    setWorkGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              localProducts: [
                pick,
                ...g.localProducts.filter((p) => p.id !== pick.id),
              ],
              selectedProductIds: g.selectedProductIds.includes(pick.id)
                ? g.selectedProductIds
                : [...g.selectedProductIds, pick.id],
            }
          : g,
      ),
    )
    invalidateCatalogCache('workspace-products')
    void refreshCatalog()
    setOk(`已上传商品「${pick.name}」`)
  }

  const ingestCreatedImageSet = (groupId: string, set: ImageSetDetail) => {
    const leaves = imageSetDetailToScenes(set)
    const leafIds = leaves.map((s) => s.id)
    writeCatalogDetail(imageSetDetailCacheKey(set.id), set)
    invalidateCatalogCache('image-sets')
    setWorkGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        const withoutDup = g.localScenes.filter(
          (s) => !leafIds.includes(s.id) && s.setId !== set.id,
        )
        return {
          ...g,
          localScenes: [...leaves, ...withoutDup],
          selectedSceneIds: [
            ...new Set([...g.selectedSceneIds, ...leafIds]),
          ],
        }
      }),
    )
    void refreshCatalog()
    setOk(
      leaves.length > 0
        ? `已上传套图「${set.name}」· ${leaves.length} 张`
        : `已上传套图「${set.name}」`,
    )
  }

  const removeGroupProduct = (groupId: string, id: string) => {
    void (async () => {
      const pick =
        productsForGroup(groupId).find((p) => p.id === id) ??
        catalogProducts.find((p) => p.id === id)
      if (!pick?.removable) {
        setWorkGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  selectedProductIds: g.selectedProductIds.filter((x) => x !== id),
                }
              : g,
          ),
        )
        return
      }
      if (!window.confirm(`确定删除商品「${pick.name}」？此操作不可恢复。`)) {
        return
      }
      setPending(true)
      setError(null)
      try {
        await port.deleteProduct(id)
        setWorkGroups((prev) =>
          prev.map((g) => ({
            ...g,
            localProducts: g.localProducts.filter((p) => p.id !== id),
            selectedProductIds: g.selectedProductIds.filter((x) => x !== id),
          })),
        )
        invalidateCatalogCache('workspace-products')
        await refreshCatalog()
        setOk(`已删除商品「${pick.name}」`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '删除商品失败')
      } finally {
        setPending(false)
      }
    })()
  }

  const removeGroupScene = (groupId: string, id: string) => {
    void (async () => {
      const pick =
        scenesForGroup(groupId).find((s) => s.id === id) ??
        catalogScenes.find((s) => s.id === id)
      if (!pick?.removable) {
        setError('该效果图不可删除（套图包场景）')
        return
      }
      if (!window.confirm(`确定删除效果图「${pick.name}」？此操作不可恢复。`)) {
        return
      }
      setPending(true)
      setError(null)
      try {
        await port.deleteScene(pick)
        setWorkGroups((prev) =>
          prev.map((g) => ({
            ...g,
            localScenes: g.localScenes.filter((s) => s.id !== id),
            selectedSceneIds: g.selectedSceneIds.filter((x) => x !== id),
          })),
        )
        await refreshCatalog()
        setOk(`已删除效果图「${pick.name}」`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '删除效果图失败')
      } finally {
        setPending(false)
      }
    })()
  }

  const removeGroupProducts = (groupId: string, ids: string[]) => {
    void (async () => {
      if (ids.length === 0) return
      const picks = productsForGroup(groupId).filter((p) => ids.includes(p.id))
      const removable = picks.filter((p) => p.removable)
      if (removable.length === 0) {
        setWorkGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  selectedProductIds: g.selectedProductIds.filter(
                    (x) => !ids.includes(x),
                  ),
                }
              : g,
          ),
        )
        return
      }
      const label =
        removable.length === 1
          ? `商品「${removable[0]!.name}」`
          : `分类下的 ${removable.length} 个商品`
      if (!window.confirm(`确定删除${label}？此操作不可恢复。`)) return
      setPending(true)
      setError(null)
      try {
        for (const pick of removable) {
          await port.deleteProduct(pick.id)
        }
        const drop = new Set(removable.map((p) => p.id))
        setWorkGroups((prev) =>
          prev.map((g) => ({
            ...g,
            localProducts: g.localProducts.filter((p) => !drop.has(p.id)),
            selectedProductIds: g.selectedProductIds.filter((x) => !drop.has(x)),
          })),
        )
        invalidateCatalogCache('workspace-products')
        await refreshCatalog()
        setOk(`已删除 ${removable.length} 个商品`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '删除商品失败')
      } finally {
        setPending(false)
      }
    })()
  }

  const removeGroupScenes = (groupId: string, ids: string[]) => {
    void (async () => {
      if (ids.length === 0) return
      const picks = scenesForGroup(groupId).filter((s) => ids.includes(s.id))
      const removable = picks.filter((s) => s.removable)
      if (removable.length === 0) {
        setError('该分类下的效果图不可删除（套图包场景）')
        return
      }
      const label =
        removable.length === 1
          ? `效果图「${removable[0]!.name}」`
          : `分类下的 ${removable.length} 张效果图`
      if (!window.confirm(`确定删除${label}？此操作不可恢复。`)) return
      setPending(true)
      setError(null)
      try {
        for (const pick of removable) {
          await port.deleteScene(pick)
        }
        const drop = new Set(removable.map((s) => s.id))
        setWorkGroups((prev) =>
          prev.map((g) => ({
            ...g,
            localScenes: g.localScenes.filter((s) => !drop.has(s.id)),
            selectedSceneIds: g.selectedSceneIds.filter((x) => !drop.has(x)),
          })),
        )
        await refreshCatalog()
        setOk(`已删除 ${removable.length} 张效果图`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '删除效果图失败')
      } finally {
        setPending(false)
      }
    })()
  }

  const downloadProductsByIds = async (groupId: string, ids: string[]) => {
    if (ids.length === 0) {
      setError('请先选择要下载的商品')
      return
    }
    const token = getSessionToken()
    if (!token) {
      setError('请先登录')
      return
    }
    setPending(true)
    setError(null)
    try {
      const picks = productsForGroup(groupId).filter((p) => ids.includes(p.id))
      const items: {
        objectKey: string
        filename: string
        folder?: string | null
      }[] = []
      for (const p of picks) {
        const detail = await fetchProductDetail(token, p.id)
        const folder = `${detail.category || '未分类'}/${detail.sku || detail.name}`
        if (detail.assets.length > 0) {
          for (const asset of detail.assets) {
            if (!asset.objectKey) continue
            items.push({
              objectKey: asset.objectKey,
              filename: `${asset.label || '素材'}.jpg`,
              folder,
            })
          }
        } else if (detail.coverObjectKey) {
          items.push({
            objectKey: detail.coverObjectKey,
            filename: `${detail.sku || detail.name}.jpg`,
            folder,
          })
        }
      }
      if (items.length === 0) {
        setError('所选商品没有可下载的素材')
        return
      }
      await download({
        token,
        items,
        zipFilename:
          picks.length === 1
            ? `${picks[0]!.sku || picks[0]!.name}.zip`
            : `商品套图-商品-${picks.length}.zip`,
        forceZip: true,
        label: picks.length === 1 ? picks[0]!.sku || picks[0]!.name : '商品图',
      })
      setOk(`已下载 ${items.length} 张商品图`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败')
    } finally {
      setPending(false)
    }
  }

  const downloadScenesByIds = async (_groupId: string, ids: string[]) => {
    if (ids.length === 0) {
      setError('请先选择要下载的效果图')
      return
    }
    const token = getSessionToken()
    if (!token) {
      setError('请先登录')
      return
    }
    setPending(true)
    setError(null)
    try {
      const selected = scenesForGroup(_groupId).filter((s) =>
        ids.includes(s.id),
      )
      const picks: ScenePick[] = []
      for (const s of selected) {
        if (s.packStub) {
          const leaves = await expandPackStub(s)
          picks.push(...leaves.filter((leaf) => !leaf.packStub))
        } else {
          picks.push(s)
        }
      }
      const items = picks
        .map((s) => {
          // Prefer objectKey so preview-expand thumbs are never downloaded as originals.
          const objectKey = String(s.objectKey ?? '').trim() || null
          if (objectKey) {
            return {
              objectKey,
              url: null as string | null,
              filename: `${s.name}.jpg`,
            }
          }
          const url = displayFullUrl({
            imageUrl: s.imageUrl,
            thumbUrl: s.thumbUrl,
          })
          if (url) {
            return {
              objectKey: null as string | null,
              url,
              filename: `${s.name}.jpg`,
            }
          }
          return null
        })
        .filter((item): item is NonNullable<typeof item> => item != null)
      if (items.length === 0) {
        setError('所选效果图没有可下载的地址')
        return
      }
      await download({
        token,
        items,
        zipFilename: `商品套图-效果图-${items.length}.zip`,
        forceZip: true,
        label: `效果图 ${items.length} 张`,
      })
      setOk(`已下载 ${items.length} 张效果图`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败')
    } finally {
      setPending(false)
    }
  }

  const matrixJobCount = useMemo(() => {
    return countProductSetMatrixJobs({
      groups: workGroups.map((g) => {
        let effectCount = 0
        for (const id of g.selectedSceneIds) {
          const scene =
            catalogScenes.find((s) => s.id === id) ??
            g.localScenes.find((s) => s.id === id)
          if (!scene) {
            effectCount += 1
            continue
          }
          // Pack stub still selected mid-expand → count declared size.
          effectCount += scene.packStub
            ? Math.max(1, scene.sceneCount ?? 1)
            : 1
        }
        return {
          productCount: g.selectedProductIds.length,
          effectCount,
        }
      }),
    })
  }, [workGroups, catalogScenes])

  const estimatedPoints = matrixJobCount * pointsPerJob

  const canGenerate =
    matrixJobCount > 0 &&
    !pending &&
    !catalogLoading &&
    !sceneFolderLoading

  const generate = async () => {
    if (matrixJobCount < 1 || pending) return
    if (user && user.pointsBalance <= 0 && recharge) {
      recharge.requestRecharge({ balance: user.pointsBalance, cost: null })
      return
    }
    const fromEl =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setPending(true)
    setError(null)
    setOk(null)
    try {
      const groups: {
        productIds: string[]
        sceneIds: string[]
        products: ProductPick[]
        scenes: ScenePick[]
      }[] = []

      for (const g of workGroups) {
        const products = productsForGroup(g.id).filter((p) =>
          g.selectedProductIds.includes(p.id),
        )
        if (products.length === 0) continue

        const sceneById = new Map<string, ScenePick>()
        for (const s of scenesForGroup(g.id)) sceneById.set(s.id, s)
        for (const s of catalogScenes) sceneById.set(s.id, s)
        for (const s of g.localScenes) sceneById.set(s.id, s)

        const expanded: ScenePick[] = []
        for (const id of g.selectedSceneIds) {
          const row = sceneById.get(id)
          if (!row) continue
          if (row.packStub) {
            const scenes = await expandPackStub(row)
            expanded.push(...scenes)
          } else {
            expanded.push(row)
          }
        }
        const unique = [
          ...new Map(expanded.map((s) => [s.id, s])).values(),
        ].filter((s) => !s.packStub)
        if (unique.length === 0) continue

        setWorkGroups((prev) =>
          prev.map((row) =>
            row.id === g.id
              ? { ...row, selectedSceneIds: unique.map((s) => s.id) }
              : row,
          ),
        )

        groups.push({
          productIds: products.map((p) => p.id),
          sceneIds: unique.map((s) => s.id),
          products,
          scenes: unique,
        })
      }

      if (groups.length === 0) {
        throw new Error('请选择商品与效果图（套图需展开后才能生成）')
      }

      const result = await port.generate({
        groups,
        resolution,
        note: null,
        pointsPerJob,
      })
      jobsQueue?.notifyJobCreated(fromEl, 1)
      setOk(result.message)
    } catch (err) {
      const raw = err instanceof Error ? err.message : '生成失败'
      if (/Insufficient points|积分不足/i.test(raw) && recharge) {
        recharge.requestRecharge({
          balance: user?.pointsBalance ?? null,
          cost: estimatedPoints > 0 ? estimatedPoints : null,
        })
      } else {
        setError(raw)
      }
    } finally {
      setPending(false)
    }
  }

  return {
    workGroups,
    activeGroupId,
    productCategories,
    sceneCategories,
    resolution,
    pending,
    catalogLoading,
    productsLoading,
    sceneFolderLoading,
    error,
    ok,
    estimatedPoints,
    matrixJobCount,
    pointsPerJob,
    canGenerate,
    setResolution,
    setActiveGroup,
    goPrevGroup,
    goNextGroup,
    addGroup,
    removeGroup,
    setGroupProductCategory: (groupId, v) =>
      patchGroup(groupId, { productCategory: v }),
    setGroupProductQuery: (groupId, v) =>
      patchGroup(groupId, { productQuery: v }),
    setGroupEffectCategory: (groupId, v) =>
      patchGroup(groupId, { effectCategory: v }),
    setGroupEffectQuery: (groupId, v) =>
      patchGroup(groupId, { effectQuery: v }),
    productsForGroup,
    scenesForGroup,
    toggleGroupProduct,
    toggleGroupScene,
    selectGroupProducts,
    selectGroupScenes,
    ensureSceneFolderLoaded,
    clearGroupProducts,
    clearGroupScenes,
    ingestCreatedProduct,
    ingestCreatedImageSet,
    removeGroupProduct,
    removeGroupScene,
    removeGroupProducts,
    removeGroupScenes,
    downloadProductsByIds,
    downloadScenesByIds,
    generate,
    refreshCatalog,
  }
}
