import { useCallback, useEffect, useRef, useState } from 'react'
import {
  VIDEOGEN_WALL_CATEGORIES,
  VIDEOGEN_WALL_DEFAULT_CATEGORY_ID,
  type Template,
  type VideogenWallCategory,
} from '@vertexidea/shared'
import { fetchVideoTemplateCatalog } from '../../../api/resources'
import { useApiGuard } from '../../../hooks/useApiGuard'
import {
  RECOVERING_MESSAGE,
  createAutoRecoverLoad,
} from '../../../lib/auto-recover-load'
import {
  readCatalogCache,
  writeCatalogCache,
  type VideoTemplateCatalogCache,
} from '../../models/catalogCache'

const CACHE_KEY = 'catalog:video-templates' as const

/**
 * Shared videogen template wall — public catalog, independent of composer mode.
 * Fetches on mount / query / category change, or explicit refresh().
 */
export function useVideoTemplateWall() {
  const { token, onError } = useApiGuard()
  const [category, setCategory] = useState(VIDEOGEN_WALL_DEFAULT_CATEGORY_ID)
  const [query, setQuery] = useState('')
  const cached = readCatalogCache<VideoTemplateCatalogCache>(CACHE_KEY)
  const [items, setItems] = useState<Template[]>(() =>
    cached && !cached.stale ? cached.data.items : [],
  )
  const [categories, setCategories] = useState<VideogenWallCategory[]>(() =>
    cached && !cached.stale
      ? cached.data.categories
      : [...VIDEOGEN_WALL_CATEGORIES],
  )
  const [loading, setLoading] = useState(
    () => !(cached && !cached.stale && cached.data.items.length > 0),
  )
  const [error, setError] = useState<string | null>(null)

  const tokenRef = useRef(token)
  const onErrorRef = useRef(onError)
  tokenRef.current = token
  onErrorRef.current = onError

  const hasDataRef = useRef(false)
  hasDataRef.current = items.length > 0

  const loadOnce = useCallback(async () => {
    const fullList =
      category === VIDEOGEN_WALL_DEFAULT_CATEGORY_ID && !query.trim()
    const data = await fetchVideoTemplateCatalog(tokenRef.current, {
      category,
      q: query.trim() || undefined,
      pageSize: 50,
    })
    if (fullList) writeCatalogCache(CACHE_KEY, data)
    setItems(data.items)
    setCategories(
      data.categories.length > 0
        ? data.categories
        : [...VIDEOGEN_WALL_CATEGORIES],
    )
  }, [category, query])

  const loadOnceRef = useRef(loadOnce)
  loadOnceRef.current = loadOnce

  useEffect(() => {
    const fullList =
      category === VIDEOGEN_WALL_DEFAULT_CATEGORY_ID && !query.trim()
    const hit = fullList
      ? readCatalogCache<VideoTemplateCatalogCache>(CACHE_KEY)
      : null
    let painted = Boolean(hit) || hasDataRef.current
    if (hit) {
      setItems(hit.data.items)
      setCategories(
        hit.data.categories.length > 0
          ? hit.data.categories
          : [...VIDEOGEN_WALL_CATEGORIES],
      )
      setError(null)
      setLoading(false)
      if (!hit.stale && !hit.halfStale) return
    } else if (!painted) {
      setLoading(true)
    }

    const controller = createAutoRecoverLoad({
      load: () => loadOnceRef.current(),
      onDegradedChange: (degraded) => {
        if (degraded) setError(RECOVERING_MESSAGE)
        else
          setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    void controller
      .run()
      .then(() => {
        setError(null)
      })
      .catch((err) => {
        setError(onErrorRef.current(err))
        if (!painted) setItems([])
      })
      .finally(() => {
        setLoading(false)
      })
    return () => controller.dispose()
  }, [category, query])

  const refresh = useCallback(() => {
    setLoading(true)
    void loadOnce()
      .then(() => setError(null))
      .catch((err) => setError(onErrorRef.current(err)))
      .finally(() => setLoading(false))
  }, [loadOnce])

  const activeCategory =
    categories.find((c) => c.id === category) ?? categories[0] ?? null

  return {
    items,
    categories,
    category,
    setCategory,
    query,
    setQuery,
    loading,
    error,
    refresh,
    activeCategory,
    hasItems: items.length > 0,
  }
}
