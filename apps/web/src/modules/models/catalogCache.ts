import type {
  ImageSetGroup,
  ImageSetListResponse,
  ProductSetListResponse,
  Template,
  VideoTemplateCatalogResponse,
} from '@vertexidea/shared'

/** Below typical signed cover URL TTL (~15m). */
export const IMAGE_SETS_TTL_MS = 4 * 60_000
export const PRODUCT_SETS_TTL_MS = IMAGE_SETS_TTL_MS
export const VIDEO_TEMPLATES_TTL_MS = 10 * 60_000
/** Shared videogen wall catalog (system templates). */
export const CATALOG_VIDEO_TEMPLATES_TTL_MS = VIDEO_TEMPLATES_TTL_MS
/** Product-set workspace left pane (tenant products). */
export const WORKSPACE_PRODUCTS_TTL_MS = IMAGE_SETS_TTL_MS

export type CatalogCacheKey =
  | 'image-sets'
  | 'product-sets'
  | 'templates:video'
  | 'catalog:video-templates'
  | 'workspace-products'

type Entry<T> = { at: number; data: T }

const LIST_PREFIX = 'vi.catalog.v2.'
const DETAIL_PREFIX = 'vi.catalog.detail.v2.'
const DETAIL_TTL_MS = IMAGE_SETS_TTL_MS

const store = new Map<CatalogCacheKey, Entry<unknown>>()
const detailStore = new Map<string, Entry<unknown>>()

export type CatalogCacheHit<T> = {
  data: T
  ageMs: number
  stale: boolean
  halfStale: boolean
}

function browserStorage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null
    return sessionStorage
  } catch {
    return null
  }
}

function readStored<T>(storageKey: string): Entry<T> | null {
  const raw = browserStorage()?.getItem(storageKey)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Entry<T>
    if (!parsed || typeof parsed.at !== 'number' || !('data' in parsed)) return null
    return parsed
  } catch {
    return null
  }
}

function writeStored(storageKey: string, entry: Entry<unknown>): void {
  try {
    browserStorage()?.setItem(storageKey, JSON.stringify(entry))
  } catch {
    /* quota or private mode — memory cache still works */
  }
}

function removeStored(storageKey: string): void {
  try {
    browserStorage()?.removeItem(storageKey)
  } catch {
    /* ignore */
  }
}

function removeStoredPrefix(prefix: string): void {
  const box = browserStorage()
  if (!box) return
  const keys: string[] = []
  for (let i = 0; i < box.length; i += 1) {
    const key = box.key(i)
    if (key?.startsWith(prefix)) keys.push(key)
  }
  for (const key of keys) box.removeItem(key)
}

function asHit<T>(entry: Entry<T>, ttl: number): CatalogCacheHit<T> {
  const ageMs = Date.now() - entry.at
  return {
    data: entry.data,
    ageMs,
    stale: ageMs >= ttl,
    halfStale: ageMs >= ttl / 2,
  }
}

const TTL: Record<CatalogCacheKey, number> = {
  'image-sets': IMAGE_SETS_TTL_MS,
  'product-sets': PRODUCT_SETS_TTL_MS,
  'templates:video': VIDEO_TEMPLATES_TTL_MS,
  'catalog:video-templates': CATALOG_VIDEO_TEMPLATES_TTL_MS,
  'workspace-products': WORKSPACE_PRODUCTS_TTL_MS,
}

export type ImageSetsCache = ImageSetListResponse
export type ProductSetsCache = ProductSetListResponse
export type VideoTemplatesCache = { items: Template[] }
export type VideoTemplateCatalogCache = VideoTemplateCatalogResponse

/** Tenant product picks + category labels for 商品套图 left pane. */
export type WorkspaceProductsCache = {
  products: Array<{
    id: string
    name: string
    url: string
    sku?: string | null
    category?: string | null
    coverObjectKey?: string | null
    assetCount?: number
    removable?: boolean
  }>
  categories: string[]
}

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
): CatalogCacheHit<T> | null {
  let entry = store.get(key) as Entry<T> | undefined
  if (!entry) {
    const stored = readStored<T>(LIST_PREFIX + key)
    if (!stored) return null
    store.set(key, stored)
    entry = stored
  }
  return asHit(entry, TTL[key])
}

export function writeCatalogCache<T>(key: CatalogCacheKey, data: T): void {
  const entry: Entry<T> = { at: Date.now(), data }
  store.set(key, entry)
  writeStored(LIST_PREFIX + key, entry)
}

export function productSetDetailCacheKey(group: string, id: string): string {
  return `product-set:${encodeURIComponent(group)}/${encodeURIComponent(id)}`
}

export function imageSetDetailCacheKey(id: string): string {
  return `image-set:${id}`
}

/** Opened template / product-set detail, same TTL as the list covers. */
export function readCatalogDetail<T>(key: string): CatalogCacheHit<T> | null {
  let entry = detailStore.get(key) as Entry<T> | undefined
  if (!entry) {
    const stored = readStored<T>(DETAIL_PREFIX + key)
    if (!stored) return null
    detailStore.set(key, stored)
    entry = stored
  }
  return asHit(entry, DETAIL_TTL_MS)
}

export function writeCatalogDetail<T>(key: string, data: T): void {
  const entry: Entry<T> = { at: Date.now(), data }
  detailStore.set(key, entry)
  writeStored(DETAIL_PREFIX + key, entry)
}

export function invalidateCatalogCache(
  key: CatalogCacheKey | 'all' = 'all',
): void {
  if (key === 'all') {
    store.clear()
    detailStore.clear()
    removeStoredPrefix(LIST_PREFIX)
    removeStoredPrefix(DETAIL_PREFIX)
    return
  }
  store.delete(key)
  removeStored(LIST_PREFIX + key)
}
