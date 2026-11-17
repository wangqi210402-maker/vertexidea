import { useCallback, useEffect, useRef, useState } from 'react'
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
import { subscribeUserEvents } from '../../api/realtime'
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
  const reloadGen = useRef(0)

  const reloadCategories = useCallback(async () => {
    if (!token) {
      setCategories([])
      return
    }
    const data = await fetchLibraryCategories(token, kind)
    setCategories(data.items)
  }, [token, kind])

  const reload = useCallback(async (mode?: { quiet?: boolean }) => {
    const quiet = Boolean(mode?.quiet)
    const gen = ++reloadGen.current
    if (!quiet) setLoading(true)
    try {
      // Personal library — guest empty (A12); no LoginGate on passive load.
      if (!token) {
        if (gen !== reloadGen.current) return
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
      const [catData, listed] = await Promise.all([
        fetchLibraryCategories(token, kind),
        tab === 'models'
          ? fetchLibraryModels(token, opts)
          : tab === 'garments'
            ? fetchLibraryGarments(token, opts)
            : fetchLibraryScenes(token, opts),
      ])
      if (gen !== reloadGen.current) return
      if (tab === 'models') setModels(listed.items as LibraryModelSummary[])
      else if (tab === 'garments') {
        setGarments(listed.items as LibraryGarmentSummary[])
      } else setScenes(listed.items as LibrarySceneSummary[])
      setCategories(catData.items)
      setError(null)
    } catch (err) {
      if (gen !== reloadGen.current) return
      if (!quiet) setError(onError(err))
    } finally {
      if (gen === reloadGen.current && !quiet) setLoading(false)
    }
  }, [token, onError, tab, q, readyOnly, categoryFilter, kind])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!token || tab !== 'models') return
    const sub = subscribeUserEvents(token, {
      onEvent(ev) {
        if (ev.type !== 'job.succeeded') return
        void reload({ quiet: true })
      },
    })
    return () => sub.close()
  }, [token, tab, reload])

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
