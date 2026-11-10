import { useCallback, useEffect, useState } from 'react'
import type {
  LibraryGarmentSummary,
  LibraryModelSummary,
} from '@vertexidea/shared'
import { fetchLibraryGarments, fetchLibraryModels } from '../../api/library'
import { useApiGuard } from '../../hooks/useApiGuard'

export type LibraryTab = 'models' | 'garments'

export function useLibraryCatalog(tab: LibraryTab, q: string, readyOnly: boolean) {
  const { token, requireToken, onError } = useApiGuard()
  const [models, setModels] = useState<LibraryModelSummary[]>([])
  const [garments, setGarments] = useState<LibraryGarmentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const tok = requireToken()
      const opts = {
        q: q.trim() || undefined,
        ready: readyOnly ? true : undefined,
        pageSize: 100,
      }
      if (tab === 'models') {
        const data = await fetchLibraryModels(tok, opts)
        setModels(data.items)
      } else {
        const data = await fetchLibraryGarments(tok, opts)
        setGarments(data.items)
      }
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, tab, q, readyOnly])

  useEffect(() => {
    void reload()
  }, [reload])

  return {
    models,
    garments,
    loading,
    error,
    setError,
    reload,
    requireToken,
    onError,
    token: token ?? '',
  }
}
