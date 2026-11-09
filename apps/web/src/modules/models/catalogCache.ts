import type {
  ImageSetGroup,
  ImageSetListResponse,
  ProductSetListResponse,
  Template,
} from '@vertexidea/shared'

/** Below typical signed cover URL TTL (~15m). */
export const IMAGE_SETS_TTL_MS = 4 * 60_000
export const PRODUCT_SETS_TTL_MS = IMAGE_SETS_TTL_MS
export const VIDEO_TEMPLATES_TTL_MS = 10 * 60_000

export type CatalogCacheKey =
  | 'image-sets'
  | 'product-sets'
  | 'templates:video'

type Entry<T> = { at: number; data: T }

const store = new Map<CatalogCacheKey, Entry<unknown>>()

const TTL: Record<CatalogCacheKey, number> = {
  'image-sets': IMAGE_SETS_TTL_MS,
  'product-sets': PRODUCT_SETS_TTL_MS,
  'templates:video': VIDEO_TEMPLATES_TTL_MS,
}

export type ImageSetsCache = ImageSetListResponse
export type ProductSetsCache = ProductSetListResponse
export type VideoTemplatesCache = { items: Template[] }

export type CatalogSetSource = 'public' | 'private'

/** Unified wall card for public aicgy packs + tenant image sets. */
export type CatalogSetCard = {
  source: CatalogSetSource
  id: string
  /** Display group name. */
  group: string
  /** Private only — image_set_groups.id */
  groupId?: string
  name: string
  count: number
  coverUrl: string | null
}

export type SetScope = 'all' | 'public' | 'private'

export function toPrivateCards(
  data: ImageSetListResponse,
): CatalogSetCard[] {
  return data.sets.map((s) => ({
    source: 'private' as const,
    id: s.id,
    group: s.group,
    groupId: s.groupId,
    name: s.name,
    count: s.count,
    coverUrl: s.coverUrl,
  }))
}

export function toPublicCards(
  data: ProductSetListResponse,
): CatalogSetCard[] {
  return data.sets.map((s) => ({
    source: 'public' as const,
    id: s.id,
    group: s.group,
    name: s.name,
    count: s.count,
    coverUrl: s.coverUrl,
  }))
}

export function mergeGroupLabels(
  privateGroups: ImageSetGroup[],
  publicGroups: string[],
  scope: SetScope,
): string[] {
  const names = new Set<string>()
  if (scope === 'all' || scope === 'private') {
    for (const g of privateGroups) names.add(g.name)
  }
  if (scope === 'all' || scope === 'public') {
    for (const g of publicGroups) names.add(g)
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'zh'))
}

export type PrivateFolderCard = {
  id: string
  name: string
  setCount: number
  coverUrl: string | null
}

/** Folder wall cards for 「我的」— cover = newest set cover in group. */
export function toPrivateFolderCards(
  groups: ImageSetGroup[],
  privateSets: CatalogSetCard[],
): PrivateFolderCard[] {
  return groups.map((g) => {
    const inGroup = privateSets.filter((s) => s.groupId === g.id)
    const coverUrl =
      inGroup.find((s) => Boolean(s.coverUrl))?.coverUrl ?? null
    return {
      id: g.id,
      name: g.name,
      setCount: inGroup.length,
      coverUrl,
    }
  })
}

export function readCatalogCache<T>(
  key: CatalogCacheKey,
): { data: T; ageMs: number; stale: boolean; halfStale: boolean } | null {
  const entry = store.get(key) as Entry<T> | undefined
  if (!entry) return null
  const ageMs = Date.now() - entry.at
  const ttl = TTL[key]
  return {
    data: entry.data,
    ageMs,
    stale: ageMs >= ttl,
    halfStale: ageMs >= ttl / 2,
  }
}

export function writeCatalogCache<T>(key: CatalogCacheKey, data: T): void {
  store.set(key, { at: Date.now(), data })
}

export function invalidateCatalogCache(
  key: CatalogCacheKey | 'all' = 'all',
): void {
  if (key === 'all') store.clear()
  else store.delete(key)
}
