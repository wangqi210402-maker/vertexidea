import { useCallback, useEffect, useState } from 'react'
import type {
  LibraryGarmentSummary,
  LibraryModelSummary,
  LibrarySceneSummary,
} from '@vertexidea/shared'
import {
  fetchLibraryGarments,
  fetchLibraryModels,
  fetchLibraryScenes,
} from '../../api/library'
import { useApiGuard } from '../../hooks/useApiGuard'

export type LibraryTab = 'models' | 'garments' | 'scenes'

export function useLibraryCatalog(tab: LibraryTab, q: string, readyOnly: boolean) {
  const { token, requireToken, onError } = useApiGuard()
  const [models, setModels] = useState<LibraryModelSummary[]>([])
  const [garments, setGarments] = useState<LibraryGarmentSummary[]>([])
  const [scenes, setScenes] = useState<LibrarySceneSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      // Personal library — guest empty (A12); no LoginGate on passive load.
      if (!token) {
        setModels([])
        setGarments([])
        setScenes([])
        setError(null)
        return
      }
      const opts = {
        q: q.trim() || undefined,
        ready: readyOnly ? true : undefined,
        pageSize: 100,
      }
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
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [token, onError, tab, q, readyOnly])

  useEffect(() => {
    void reload()
  }, [reload])

  return {
    models,
    garments,
    scenes,
    loading,
    error,
    setError,
    reload,
    requireToken,
    onError,
    token: token ?? '',
  }
}
