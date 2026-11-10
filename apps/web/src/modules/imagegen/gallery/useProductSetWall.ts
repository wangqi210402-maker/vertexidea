import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ProductSetSummary } from '@vertexidea/shared'
import { fetchProductSets } from '../../../api/resources'
import { useApiGuard } from '../../../hooks/useApiGuard'
import {
  readCatalogCache,
  writeCatalogCache,
  type ProductSetsCache,
} from '../../models/catalogCache'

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
  const cachedWall = readCatalogCache<ProductSetsCache>('product-sets')
  const [sets, setSets] = useState<ProductSetSummary[]>(() =>
    cachedWall && !cachedWall.stale ? cachedWall.data.sets : [],
  )
  const [groups, setGroups] = useState<string[]>(() =>
    cachedWall && !cachedWall.stale ? cachedWall.data.groups : [],
  )
  const [loading, setLoading] = useState(
    () => !(cachedWall && !cachedWall.stale && cachedWall.data.sets.length > 0),
  )
  const [error, setError] = useState<string | null>(null)

  const requireTokenRef = useRef(requireToken)
  const onErrorRef = useRef(onError)
  requireTokenRef.current = requireToken
  onErrorRef.current = onError

  const hasDataRef = useRef(false)
  hasDataRef.current = sets.length > 0

  const load = useCallback(async (force = false) => {
    const fullList = category === 'all' && !query.trim()
    const hit =
      !force && fullList
        ? readCatalogCache<ProductSetsCache>('product-sets')
        : null
    let painted = Boolean(hit) || hasDataRef.current
    if (hit) {
      setGroups(hit.data.groups)
      setSets(hit.data.sets)
      setError(null)
      setLoading(false)
      if (!hit.stale && !hit.halfStale) return
    } else if (!painted) {
      setLoading(true)
    } else if (force) {
      setLoading(true)
    }
    try {
      const token = requireTokenRef.current()
      const data = await fetchProductSets(token, {
        group: category === 'all' ? undefined : category,
        q: query || undefined,
      })
      if (fullList) writeCatalogCache('product-sets', data)
      setGroups(data.groups)
      setSets(data.sets)
      setError(null)
    } catch (err) {
      setError(onErrorRef.current(err))
      if (!painted) setSets([])
    } finally {
      setLoading(false)
    }
  }, [category, query])

  useEffect(() => {
    void load()
  }, [load])

  const refresh = useCallback(() => {
    void load(true)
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
