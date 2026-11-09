import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ProductSetSummary } from '@vertexidea/shared'
import { fetchProductSets } from '../../../api/resources'
import { useApiGuard } from '../../../hooks/useApiGuard'

function parseSetQuery(
  raw: string | null,
): { group: string; id: string } | null {
  if (!raw) return null
  const i = raw.indexOf('/')
  if (i <= 0 || i >= raw.length - 1) return null
  return { group: raw.slice(0, i), id: raw.slice(i + 1) }
}

/**
 * Product-set gallery data — independent of imagegen featureKey.
 * Fetches only on mount, category/query change, or explicit refresh().
 */
export function useProductSetWall() {
  const { requireToken, onError } = useApiGuard()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeSet = parseSetQuery(searchParams.get('set'))

  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [sets, setSets] = useState<ProductSetSummary[]>([])
  const [groups, setGroups] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const requireTokenRef = useRef(requireToken)
  const onErrorRef = useRef(onError)
  requireTokenRef.current = requireToken
  onErrorRef.current = onError

  const hasDataRef = useRef(false)
  hasDataRef.current = sets.length > 0

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireTokenRef.current()
      const data = await fetchProductSets(token, {
        group: category === 'all' ? undefined : category,
        q: query || undefined,
      })
      setGroups(data.groups)
      setSets(data.sets)
      setError(null)
    } catch (err) {
      setError(onErrorRef.current(err))
      if (!hasDataRef.current) setSets([])
    } finally {
      setLoading(false)
    }
  }, [category, query])

  useEffect(() => {
    void load()
  }, [load])

  const refresh = useCallback(() => {
    void load()
  }, [load])

  const openSet = useCallback(
    (groupId: string) => {
      const next = new URLSearchParams(searchParams)
      next.set('set', groupId)
      setSearchParams(next)
    },
    [searchParams, setSearchParams],
  )

  const closeSet = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    next.delete('set')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  return {
    sets,
    groups,
    category,
    setCategory,
    query,
    setQuery,
    loading,
    error,
    activeSet,
    refresh,
    openSet,
    closeSet,
    /** True when we have rows — UI should keep wall visible during soft refresh. */
    hasSets: sets.length > 0,
  }
}
