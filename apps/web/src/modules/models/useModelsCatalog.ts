import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ImageSetGroup, Template } from '@vertexidea/shared'
import {
  fetchImageSets,
  fetchProductSets,
  fetchTemplates,
} from '../../api/resources'
import { useApiGuard } from '../../hooks/useApiGuard'
import {
  invalidateCatalogCache,
  mergeGroupLabels,
  readCatalogCache,
  toPrivateCards,
  toPrivateFolderCards,
  toPublicCards,
  writeCatalogCache,
  type CatalogSetCard,
  type ImageSetsCache,
  type PrivateFolderCard,
  type ProductSetsCache,
  type SetScope,
  type VideoTemplatesCache,
} from './catalogCache'

export type ModelsKind = 'image' | 'video' | 'detail'
export type { CatalogSetCard, PrivateFolderCard, SetScope }

const SEARCH_DEBOUNCE_MS = 300

function filterSets(
  sets: CatalogSetCard[],
  scope: SetScope,
  groupName: string,
  q: string,
): CatalogSetCard[] {
  const needle = q.trim().toLowerCase()
  return sets.filter((s) => {
    if (scope !== 'all' && s.source !== scope) return false
    if (groupName && s.group !== groupName) return false
    if (!needle) return true
    return (
      s.name.toLowerCase().includes(needle) ||
      s.group.toLowerCase().includes(needle)
    )
  })
}

function videosHaveOrigin(items: Template[]): boolean {
  return items.every((t) => t.origin === 'system' || t.origin === 'user')
}

function filterVideos(
  items: Template[],
  tag: string,
  q: string,
  scope: SetScope,
): Template[] {
  const needle = q.trim().toLowerCase()
  return items.filter((t) => {
    if (scope === 'public' && t.origin !== 'system') return false
    if (scope === 'private' && t.origin !== 'user') return false
    if (tag && !t.tags.includes(tag)) return false
    if (!needle) return true
    return (
      t.title.toLowerCase().includes(needle) ||
      t.tags.some((tg) => tg.toLowerCase().includes(needle))
    )
  })
}

function warmSetsFromCache(): {
  privateCards: CatalogSetCard[]
  publicCards: CatalogSetCard[]
  privateGroups: ImageSetGroup[]
  publicGroups: string[]
} {
  const priv = readCatalogCache<ImageSetsCache>('image-sets')
  const pub = readCatalogCache<ProductSetsCache>('product-sets')
  return {
    privateCards:
      priv && !priv.stale ? toPrivateCards(priv.data) : [],
    publicCards: pub && !pub.stale ? toPublicCards(pub.data) : [],
    privateGroups: priv && !priv.stale ? priv.data.groups : [],
    publicGroups: pub && !pub.stale ? pub.data.groups : [],
  }
}

export function useModelsCatalog(kind: ModelsKind) {
  const { token, onError } = useApiGuard()

  const warm = warmSetsFromCache()
  const [privateCards, setPrivateCards] = useState<CatalogSetCard[]>(
    () => warm.privateCards,
  )
  const [publicCards, setPublicCards] = useState<CatalogSetCard[]>(
    () => warm.publicCards,
  )
  const [privateGroups, setPrivateGroups] = useState<ImageSetGroup[]>(
    () => warm.privateGroups,
  )
  const [publicGroups, setPublicGroups] = useState<string[]>(
    () => warm.publicGroups,
  )
  const [allVideos, setAllVideos] = useState<Template[]>(() => {
    const hit = readCatalogCache<VideoTemplatesCache>('templates:video')
    if (!hit || hit.stale || !videosHaveOrigin(hit.data.items)) return []
    return hit.data.items
  })

  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [tag, setTag] = useState('')
  const [setScope, setSetScope] = useState<SetScope>('all')
  const [setGroup, setSetGroup] = useState('')
  const [loading, setLoading] = useState(() => {
    const priv = readCatalogCache<ImageSetsCache>('image-sets')
    const pub = readCatalogCache<ProductSetsCache>('product-sets')
    return !(
      (priv && !priv.stale) ||
      (pub && !pub.stale)
    )
  })
  const [error, setError] = useState<string | null>(null)

  const tokenRef = useRef(token)
  const onErrorRef = useRef(onError)
  tokenRef.current = token
  onErrorRef.current = onError

  const inFlightRef = useRef<{ sets?: Promise<void>; videos?: Promise<void> }>(
    {},
  )
  const setsLenRef = useRef(privateCards.length + publicCards.length)
  const videosLenRef = useRef(allVideos.length)
  setsLenRef.current = privateCards.length + publicCards.length
  videosLenRef.current = allVideos.length

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(t)
  }, [q])

  const applyPrivate = useCallback((data: ImageSetsCache) => {
    writeCatalogCache('image-sets', data)
    setPrivateCards(toPrivateCards(data))
    setPrivateGroups(data.groups)
  }, [])

  const applyPublic = useCallback((data: ProductSetsCache) => {
    writeCatalogCache('product-sets', data)
    setPublicCards(toPublicCards(data))
    setPublicGroups(data.groups)
  }, [])

  const fetchSets = useCallback(
    async (force: boolean) => {
      const privHit = readCatalogCache<ImageSetsCache>('image-sets')
      const pubHit = readCatalogCache<ProductSetsCache>('product-sets')
      const privFresh = Boolean(privHit && !privHit.stale)
      const pubFresh = Boolean(pubHit && !pubHit.stale)
      const token = tokenRef.current

      if (!force && (pubFresh || (token && privFresh && pubFresh))) {
        if (token && privHit) applyPrivate(privHit.data)
        if (!token) {
          setPrivateCards([])
          setPrivateGroups([])
        }
        if (pubHit) applyPublic(pubHit.data)
        const needBg =
          (pubHit?.halfStale || (token && privHit?.halfStale)) &&
          !inFlightRef.current.sets
        if (needBg) {
          const p = (async () => {
            try {
              const t = tokenRef.current
              const [priv, pub] = await Promise.all([
                t
                  ? fetchImageSets(t).catch(() => null)
                  : Promise.resolve(null),
                fetchProductSets(t).catch(() => null),
              ])
              if (priv) applyPrivate(priv)
              else if (!t) {
                setPrivateCards([])
                setPrivateGroups([])
              }
              if (pub) applyPublic(pub)
            } catch {
              /* keep warm cache */
            } finally {
              inFlightRef.current.sets = undefined
            }
          })()
          inFlightRef.current.sets = p
        }
        return
      }

      if (inFlightRef.current.sets) {
        await inFlightRef.current.sets
        return
      }

      const showSpinner = force || setsLenRef.current === 0
      if (showSpinner) setLoading(true)
      const p = (async () => {
        try {
          const t = tokenRef.current
          const [privResult, pubResult] = await Promise.allSettled([
            t ? fetchImageSets(t) : Promise.resolve(null),
            fetchProductSets(t),
          ])
          if (privResult.status === 'fulfilled' && privResult.value) {
            applyPrivate(privResult.value)
          } else if (!t) {
            setPrivateCards([])
            setPrivateGroups([])
          } else if (!privFresh && privResult.status === 'rejected') {
            throw privResult.reason
          }
          if (pubResult.status === 'fulfilled') {
            applyPublic(pubResult.value)
          } else if (!pubFresh) {
            throw pubResult.reason
          }
          setError(null)
        } catch (err) {
          setError(onErrorRef.current(err))
        } finally {
          inFlightRef.current.sets = undefined
          if (showSpinner) setLoading(false)
        }
      })()
      inFlightRef.current.sets = p
      await p
    },
    [applyPrivate, applyPublic],
  )

  const fetchVideos = useCallback(async (force: boolean) => {
    const hit = readCatalogCache<VideoTemplatesCache>('templates:video')
    const cacheOk =
      Boolean(hit) && !hit!.stale && videosHaveOrigin(hit!.data.items)
    if (!force && cacheOk && hit) {
      setAllVideos(hit.data.items)
      if (hit.halfStale && !inFlightRef.current.videos) {
        const p = (async () => {
          try {
            const page = await fetchTemplates(tokenRef.current, {
              kind: 'video',
              pageSize: 80,
            })
            const data: VideoTemplatesCache = { items: page.items }
            writeCatalogCache('templates:video', data)
            setAllVideos(data.items)
          } catch {
            /* keep warm cache */
          } finally {
            inFlightRef.current.videos = undefined
          }
        })()
        inFlightRef.current.videos = p
      }
      return
    }

    if (inFlightRef.current.videos) {
      await inFlightRef.current.videos
      return
    }

    const showSpinner = force || videosLenRef.current === 0
    if (showSpinner) setLoading(true)
    const p = (async () => {
      try {
        const page = await fetchTemplates(tokenRef.current, {
          kind: 'video',
          pageSize: 80,
        })
        const data: VideoTemplatesCache = { items: page.items }
        writeCatalogCache('templates:video', data)
        setAllVideos(data.items)
        setError(null)
      } catch (err) {
        setError(onErrorRef.current(err))
      } finally {
        inFlightRef.current.videos = undefined
        if (showSpinner) setLoading(false)
      }
    })()
    inFlightRef.current.videos = p
    await p
  }, [])

  useEffect(() => {
    if (kind === 'image') void fetchSets(false)
    else if (kind === 'video') void fetchVideos(false)
  }, [kind, fetchSets, fetchVideos])

  const allSets = useMemo(
    () => [...privateCards, ...publicCards],
    [privateCards, publicCards],
  )

  const sets = useMemo(
    () => filterSets(allSets, setScope, setGroup, debouncedQ),
    [allSets, setScope, setGroup, debouncedQ],
  )

  const privateFolders = useMemo(
    () => toPrivateFolderCards(privateGroups, privateCards),
    [privateGroups, privateCards],
  )

  const groupLabels = useMemo(
    () => mergeGroupLabels(privateGroups, publicGroups, setScope),
    [privateGroups, publicGroups, setScope],
  )

  const videos = useMemo(
    () => filterVideos(allVideos, tag, debouncedQ, setScope),
    [allVideos, tag, debouncedQ, setScope],
  )

  const refresh = useCallback(async () => {
    if (kind === 'image') {
      invalidateCatalogCache('image-sets')
      invalidateCatalogCache('product-sets')
      await fetchSets(true)
    } else if (kind === 'video') {
      invalidateCatalogCache('templates:video')
      await fetchVideos(true)
    }
  }, [kind, fetchSets, fetchVideos])

  const invalidateVideos = useCallback(async () => {
    invalidateCatalogCache('templates:video')
    await fetchVideos(true)
  }, [fetchVideos])

  const invalidateSets = useCallback(async () => {
    invalidateCatalogCache('image-sets')
    await fetchSets(true)
  }, [fetchSets])

  const onKindChange = useCallback((next: ModelsKind) => {
    if (next === 'video') {
      setSetGroup('')
      setSetScope('all')
    }
    if (next === 'image') setTag('')
  }, [])

  const onScopeChange = useCallback((next: SetScope) => {
    setSetScope((prev) => {
      if (prev === next) return prev
      // Reset category chip when switching scope (all / public / private).
      setSetGroup('')
      return next
    })
  }, [])

  return {
    sets,
    privateCards,
    privateFolders,
    /** Private groups for create/manage dialogs. */
    setGroups: privateGroups,
    setSetGroups: setPrivateGroups,
    groupLabels,
    setScope,
    setSetScope: onScopeChange,
    videos,
    q,
    setQ,
    tag,
    setTag,
    setGroup,
    setSetGroup,
    loading,
    error,
    setError,
    refresh,
    invalidateVideos,
    invalidateSets,
    onKindChange,
  }
}
