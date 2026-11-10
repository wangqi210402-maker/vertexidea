import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  VERTEX_REPLACE_CODE,
  countProductSetMatrixJobs,
  getVertexProduct,
} from '@vertexidea/shared'
import { fetchProductDetail } from '../../../api/resources'
import { getSessionToken } from '../../../auth/session'
import { useJobsQueueOptional } from '../../../shell/jobs-queue/JobsQueueContext'
import { downloadExportImages } from '../../products/transfer/export-download'
import { apiProductSetPort, loadProductSetScenes } from './api-port'
import { applyFolderSelection } from './folder-grid'
import type { ProductSetPort } from './port'
import type {
  ProductPick,
  ProductSetResolution,
  ProductSetWorkGroup,
  ScenePick,
} from './types'
import { sceneFolderKey } from './types'

const REPLACE = getVertexProduct(VERTEX_REPLACE_CODE)!

export type ProductSetWorkspaceState = {
  workGroups: ProductSetWorkGroup[]
  activeGroupId: string
  productCategories: string[]
  sceneCategories: string[]
  resolution: ProductSetResolution
  pending: boolean
  /** First catalog fetch in flight — show page skeleton. */
  catalogLoading: boolean
  /** Expanding a 套图 pack (enter folder / select folder). */
  sceneFolderLoading: boolean
  error: string | null
  ok: string | null
  estimatedPoints: number
  matrixJobCount: number
  pointsPerJob: number
  /** True when matrix would exceed server MAX_ACTIVE_JOBS (10). */
  exceedsActiveJobCap: boolean
  maxActiveJobs: number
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
  addLocalProduct: (groupId: string, file: File) => void
  addLocalScene: (groupId: string, file: File) => void
  removeGroupProduct: (groupId: string, id: string) => void
  removeGroupScene: (groupId: string, id: string) => void
  removeGroupProducts: (groupId: string, ids: string[]) => void
  removeGroupScenes: (groupId: string, ids: string[]) => void
  downloadSelectedProducts: (groupId: string) => Promise<void>
  downloadSelectedScenes: (groupId: string) => Promise<void>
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
  const jobsQueue = useJobsQueueOptional()
  const [workGroups, setWorkGroups] = useState<ProductSetWorkGroup[]>(() => {
    const first = newGroup()
    return [first]
  })
  const [activeGroupId, setActiveGroupId] = useState(() => workGroups[0]!.id)
  const [resolution, setResolution] = useState<ProductSetResolution>(
    REPLACE.locks.defaultResolution,
  )
  const [pending, setPending] = useState(false)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [sceneFolderLoading, setSceneFolderLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [productCategories, setProductCategories] = useState<string[]>(['all'])
  const [sceneCategories, setSceneCategories] = useState<string[]>(['all'])
  const [catalogProducts, setCatalogProducts] = useState<ProductPick[]>([])
  const [catalogScenes, setCatalogScenes] = useState<ScenePick[]>([])
  const [pointsPerJob, setPointsPerJob] = useState(REPLACE.defaultPoints)
  const [catalogTick, setCatalogTick] = useState(0)

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true)
    const settled = await Promise.allSettled([
      port.listProducts(),
      port.listSceneCatalog(),
      port.listProductCategories(),
      port.listSceneCategories(),
      port.quoteReplacePoints(),
    ])
    const [productsR, scenesR, productCatsR, sceneCatsR, pointsR] = settled
    const errors: string[] = []

    if (productsR.status === 'fulfilled') setCatalogProducts(productsR.value)
    else errors.push(productsR.reason instanceof Error ? productsR.reason.message : '加载商品失败')

    if (scenesR.status === 'fulfilled') setCatalogScenes(scenesR.value)
    else errors.push(scenesR.reason instanceof Error ? scenesR.reason.message : '加载效果图失败')

    if (productCatsR.status === 'fulfilled') setProductCategories(productCatsR.value)
    else setProductCategories(['all'])

    if (sceneCatsR.status === 'fulfilled') setSceneCategories(sceneCatsR.value)
    else setSceneCategories(['all'])

    if (pointsR.status === 'fulfilled') setPointsPerJob(pointsR.value)

    setCatalogTick((n) => n + 1)
    setError(errors.length > 0 ? errors.join('；') : null)
    setCatalogLoading(false)
  }, [port])

  useEffect(() => {
    void refreshCatalog()
  }, [refreshCatalog])

  const expandPackStub = useCallback(
    async (stub: ScenePick): Promise<ScenePick[]> => {
      if (!stub.packStub) return [stub]
      // Recover group/setId from stub id when fields were stripped.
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

      const folder = sceneFolderKey(stub)
      const existing = catalogScenes.filter(
        (s) => sceneFolderKey(s) === folder && !s.packStub,
      )
      if (existing.length > 0) return existing

      const token = getSessionToken()
      if (!token) throw new Error('请先登录')
      const scenes = await loadProductSetScenes(token, group, setId)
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
      setSceneFolderLoading(true)
      setError(null)
      try {
        await expandPackStub(stub)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载套图失败')
      } finally {
        setSceneFolderLoading(false)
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

  const addLocalProduct = (groupId: string, file: File) => {
    void (async () => {
      setPending(true)
      setError(null)
      try {
        const pick = await port.uploadProduct(file)
        setWorkGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  localProducts: [pick, ...g.localProducts],
                  selectedProductIds: [...g.selectedProductIds, pick.id],
                }
              : g,
          ),
        )
        await refreshCatalog()
        setOk(`已上传商品「${pick.name}」`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '上传商品失败')
      } finally {
        setPending(false)
      }
    })()
  }

  const addLocalScene = (groupId: string, file: File) => {
    void (async () => {
      setPending(true)
      setError(null)
      try {
        const pick = await port.uploadScene(file)
        setWorkGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  localScenes: [pick, ...g.localScenes],
                  selectedSceneIds: [...g.selectedSceneIds, pick.id],
                }
              : g,
          ),
        )
        await refreshCatalog()
        setOk(`已上传效果图「${pick.name}」`)
      } catch (err) {
        setError(err instanceof Error ? err.message : '上传效果图失败')
      } finally {
        setPending(false)
      }
    })()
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
        setWorkGroups((prev) =>
          prev.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  selectedSceneIds: g.selectedSceneIds.filter((x) => x !== id),
                }
              : g,
          ),
        )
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
      await downloadExportImages({
        token,
        items,
        zipFilename:
          picks.length === 1
            ? `${picks[0]!.sku || picks[0]!.name}.zip`
            : `商品套图-商品-${picks.length}.zip`,
        forceZip: true,
      })
      setOk(`已开始下载 ${items.length} 张商品图`)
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
      const picks = scenesForGroup(_groupId).filter((s) => ids.includes(s.id))
      const items = picks
        .filter((s) => Boolean(s.objectKey))
        .map((s) => ({
          objectKey: s.objectKey!,
          filename: `${s.name}.jpg`,
        }))
      if (items.length === 0) {
        setError('所选效果图不可下载（套图包场景无对象键；本页仅展示套图，不含素材库）')
        return
      }
      await downloadExportImages({
        token,
        items,
        zipFilename: `商品套图-效果图-${items.length}.zip`,
        forceZip: true,
      })
      setOk(`已开始下载 ${items.length} 张效果图`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败')
    } finally {
      setPending(false)
    }
  }

  const downloadSelectedProducts = async (groupId: string) => {
    const group = workGroups.find((g) => g.id === groupId)
    await downloadProductsByIds(groupId, group?.selectedProductIds ?? [])
  }

  const downloadSelectedScenes = async (groupId: string) => {
    const group = workGroups.find((g) => g.id === groupId)
    await downloadScenesByIds(groupId, group?.selectedSceneIds ?? [])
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

  /** Server hard cap in JobService.reserveQuota — surface before submit. */
  const MAX_ACTIVE_JOBS = 10
  const exceedsActiveJobCap = matrixJobCount > MAX_ACTIVE_JOBS

  const canGenerate =
    matrixJobCount > 0 &&
    !pending &&
    !catalogLoading &&
    !sceneFolderLoading &&
    !exceedsActiveJobCap

  const generate = async () => {
    if (matrixJobCount < 1 || pending) return
    if (exceedsActiveJobCap) {
      setError(
        `一次最多提交 ${MAX_ACTIVE_JOBS} 个进行中任务（当前矩阵 ${matrixJobCount} 个）。请减少商品或效果图后再提交。`,
      )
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
      jobsQueue?.notifyJobCreated(fromEl, result.jobIds.length)
      setOk(result.message)
    } catch (err) {
      const raw = err instanceof Error ? err.message : '生成失败'
      if (/进行中任务已达上限|maxActiveJobs|active job/i.test(raw)) {
        setError(
          `进行中任务已达上限（最多 ${MAX_ACTIVE_JOBS} 个并发）。请等待任务完成后再提交，或减少本次矩阵规模。`,
        )
      } else if (/Insufficient points|积分不足/i.test(raw)) {
        setError(`积分不足：本次约需 ${estimatedPoints} 积分（顶点替换 × ${matrixJobCount}）`)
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
    sceneFolderLoading,
    error,
    ok,
    estimatedPoints,
    matrixJobCount,
    pointsPerJob,
    exceedsActiveJobCap,
    maxActiveJobs: MAX_ACTIVE_JOBS,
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
    addLocalProduct,
    addLocalScene,
    removeGroupProduct,
    removeGroupScene,
    removeGroupProducts,
    removeGroupScenes,
    downloadSelectedProducts,
    downloadSelectedScenes,
    downloadProductsByIds,
    downloadScenesByIds,
    generate,
    refreshCatalog,
  }
}
