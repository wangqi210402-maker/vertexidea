import { useCallback, useEffect, useState } from 'react'
import type {
  LibraryCategory,
  LibraryCategoryKind,
  LibraryGarmentSummary,
  LibraryModelSummary,
  LibrarySceneSummary,
} from '@vertexidea/shared'
import {
  fetchLibraryCategories,
  fetchLibraryGarments,
  fetchLibraryModels,
  fetchLibraryScenes,
} from '../../api/library'
import { useApiGuard } from '../../hooks/useApiGuard'

export type LibraryTab = 'models' | 'garments' | 'scenes'

/** Chip filter: all | uncategorized | a category id. */
export type CategoryFilter = 'all' | 'uncategorized' | string

export function tabToCategoryKind(tab: LibraryTab): LibraryCategoryKind {
  if (tab === 'models') return 'model'
  if (tab === 'garments') return 'garment'
  return 'scene'
}

export function useLibraryCatalog(
  tab: LibraryTab,
  q: string,
  readyOnly: boolean,
  categoryFilter: CategoryFilter = 'all',
) {
  const { token, requireToken, onError } = useApiGuard()
  const [models, setModels] = useState<LibraryModelSummary[]>([])
  const [garments, setGarments] = useState<LibraryGarmentSummary[]>([])
  const [scenes, setScenes] = useState<LibrarySceneSummary[]>([])
  const [categories, setCategories] = useState<LibraryCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const kind = tabToCategoryKind(tab)

  const reloadCategories = useCallback(async () => {
    if (!token) {
      setCategories([])
      return
    }
    const data = await fetchLibraryCategories(token, kind)
    setCategories(data.items)
  }, [token, kind])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      // Personal library — guest empty (A12); no LoginGate on passive load.
      if (!token) {
        setModels([])
        setGarments([])
        setScenes([])
        setCategories([])
        setError(null)
        return
      }
      const opts = {
        q: q.trim() || undefined,
        ready: readyOnly ? true : undefined,
        pageSize: 100,
        categoryId:
          categoryFilter !== 'all' && categoryFilter !== 'uncategorized'
            ? categoryFilter
            : undefined,
        uncategorized: categoryFilter === 'uncategorized' ? true : undefined,
      }
      const [catData] = await Promise.all([
        fetchLibraryCategories(token, kind),
        (async () => {
          if (tab === 'models') {
            const data = await fetchLibraryModels(token, opts)
            setModels(data.items)
          } else if (tab === 'garments') {
            const data = await fetchLibraryGarments(token, opts)
            setGarments(data.items)
          } else {
            const data = await fetchLibraryScenes(token, opts)
            setScenes(data.items)
          }
        })(),
      ])
      setCategories(catData.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [token, onError, tab, q, readyOnly, categoryFilter, kind])

  useEffect(() => {
    void reload()
  }, [reload])

  return {
    models,
    garments,
    scenes,
    categories,
    loading,
    error,
    setError,
    reload,
    reloadCategories,
    requireToken,
    onError,
    token: token ?? '',
    kind,
  }
}
