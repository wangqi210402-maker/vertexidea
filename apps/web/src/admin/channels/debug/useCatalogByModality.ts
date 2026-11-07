import { useCallback, useEffect, useState } from 'react'
import type { CatalogModel, ModelModality } from '@vertexidea/shared'
import { fetchCatalogModels } from '../../../api/catalog'
import { useApiGuard } from '../../../hooks/useApiGuard'
import type { CatalogByModalityState } from './types'

/**
 * Loads routable catalog models for one modality from the API.
 * Resets selection when the modality set changes.
 */
export function useCatalogByModality(
  modality: ModelModality,
): CatalogByModalityState {
  const { requireToken, onError } = useApiGuard()
  const [models, setModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchCatalogModels(token, modality)
      setModels(page.items)
      setModelId((prev) =>
        page.items.some((m) => m.id === prev) ? prev : (page.items[0]?.id ?? ''),
      )
      setError(null)
    } catch (err) {
      setError(onError(err))
      setModels([])
      setModelId('')
    } finally {
      setLoading(false)
    }
  }, [modality, requireToken, onError])

  useEffect(() => {
    void reload()
  }, [reload])

  const selected = models.find((m) => m.id === modelId) ?? null

  return {
    models,
    modelId,
    selected,
    loading,
    error,
    setModelId,
    reload,
  }
}
