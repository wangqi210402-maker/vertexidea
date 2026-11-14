import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import {
  displayFullUrl,
  displayThumbUrl,
  type ImageSetDetail,
  type ImageSetListResponse,
  type LibraryGarmentDetail,
  type LibraryGarmentSummary,
  type LibraryModelDetail,
  type LibraryModelSummary,
  type LibrarySceneDetail,
  type LibrarySceneSummary,
  type Product,
  type ProductDetail,
  type ProductSetDetail,
  type ProductSetListResponse,
  type Template,
} from '@vertexidea/shared'
import {
  Button,
  Check,
  Dialog,
  ChevronLeft,
  Chip,
  IconButton,
  Image as ImageIcon,
  Package,
  SearchField,
  Upload,
  X,
  cx,
} from '@vertexidea/ui'
import {
  fetchLibraryGarment,
  fetchLibraryGarments,
  fetchLibraryModel,
  fetchLibraryModels,
  fetchLibraryScene,
  fetchLibraryScenes,
} from '../../api/library'
import {
  createAsset,
  fetchImageSet,
  fetchImageSets,
  fetchProductDetail,
  fetchProductSet,
  fetchProductSets,
  fetchProducts,
  fetchTemplates,
} from '../../api/resources'
import {
  productSetDetailCacheKey,
  readCatalogCache,
  readCatalogDetail,
  writeCatalogCache,
  writeCatalogDetail,
  type ImageSetsCache,
  type ProductSetsCache,
  type VideoTemplatesCache,
} from '../../modules/models/catalogCache'
import { getSessionToken } from '../../auth/session'
import { SignedMediaImg } from '../SignedMediaImg'
import { uploadImageWithPreview } from '../../lib/upload-with-preview'
import {
  MEDIA_PICKER_TITLE,
  isImagePickerSlot,
  type MediaPickerSlot,
} from './media-picker-slot'
import {
  assetToMediaRef,
  sceneToMediaRef,
  templateToMediaRef,
  type MediaRef,
} from './media-ref'
import styles from './media-picker.module.css'

type TabId =
  | 'upload'
  | 'library'
  | 'assetLibrary'
  | 'model'
  | 'garment'
  | 'scene'
type AssetLibraryKind = 'models' | 'garments'
type PickPage = 'model' | 'garment' | 'scene'
type UploadTarget = 'slot' | PickPage | 'scene'

type TemplateSetCard = {
  source: 'private' | 'public'
  id: string
  group: string
  name: string
  count: number
  coverUrl: string | null
}

type TemplateSceneView = {
  id: string
  name: string
  url: string
  thumbUrl: string
  objectKey: string | null
}

type ActiveTemplate = {
  source: 'private' | 'public'
  id: string
  group: string
  name: string
  scenes: TemplateSceneView[]
}

function toPrivateTemplateCards(data: ImageSetListResponse): TemplateSetCard[] {
  return data.sets.map((s) => ({
    source: 'private',
    id: s.id,
    group: s.group,
    name: s.name,
    count: s.count,
    coverUrl: s.coverUrl,
  }))
}

function filterTemplateCards(
  cards: TemplateSetCard[],
  q: string,
): TemplateSetCard[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return cards
  return cards.filter(
    (card) =>
      card.name.toLowerCase().includes(needle) ||
      card.group.toLowerCase().includes(needle),
  )
}

function cardsFromListCache(q: string): TemplateSetCard[] | null {
  const priv = readCatalogCache<ImageSetsCache>('image-sets')
  const pub = readCatalogCache<ProductSetsCache>('product-sets')
  if (!priv && !pub) return null
  return filterTemplateCards(
    [
      ...(priv ? toPrivateTemplateCards(priv.data) : []),
      ...(pub ? toPublicTemplateCards(pub.data) : []),
    ],
    q,
  )
}

function templateDetailKey(card: TemplateSetCard): string {
  if (card.source === 'private') return `image-set:${card.id}`
  return productSetDetailCacheKey(card.group, card.id)
}

let templateListFlight: Promise<{
  priv: ImageSetListResponse
  pub: ProductSetListResponse | null
}> | null = null

function fetchTemplateLists(token: string) {
  if (!templateListFlight) {
    templateListFlight = Promise.all([
      fetchImageSets(token),
      fetchProductSets(token).catch(() => null),
    ])
      .then(([priv, pub]) => {
        writeCatalogCache('image-sets', priv)
        if (pub) writeCatalogCache('product-sets', pub)
        return { priv, pub }
      })
      .finally(() => {
        templateListFlight = null
      })
  }
  return templateListFlight
}

function toPublicTemplateCards(data: ProductSetListResponse): TemplateSetCard[] {
  return data.sets.map((s) => ({
    source: 'public',
    id: s.id,
    group: s.group,
    name: s.name,
    count: s.count,
    coverUrl: s.coverUrl,
  }))
}

type Props = {
  open: boolean
  slot: MediaPickerSlot
  selectedIds: ReadonlySet<string>
  requireToken: () => string
  onError: (err: unknown) => string
  onClose: () => void
  /**
   * Called for each picked ref (upload / asset / product / template).
   * `page` is set when the pick came from the 模特 or 服装 page.
   */
  onPick: (refs: MediaRef[], page?: PickPage) => void
  /**
   * When set, new picks/uploads are truncated to this many (remaining capacity).
   * Used by creative 参考图 with model `maxInputImages`.
   */
  maxSelect?: number
  /**
   * Image generation: replace 资产库 with 模特 / 服装 pages.
   * Each page can upload immediately and quick-pick a template.
   */
  subjectPages?: boolean
}

function privateScenes(set: ImageSetDetail): TemplateSceneView[] {
  return set.scenes.map((sc) => {
    const url = displayFullUrl({
      imageUrl: sc.imageUrl,
      thumbUrl: sc.thumbUrl,
    })
    const thumbUrl = displayThumbUrl({
      thumbUrl: sc.thumbUrl,
      imageUrl: sc.imageUrl,
    })
    return {
      id: sc.id,
      name: sc.name,
      url: url ?? '',
      thumbUrl: thumbUrl ?? url ?? '',
      objectKey: sc.objectKey ?? null,
    }
  })
}

function productDetailToRefs(detail: ProductDetail): MediaRef[] {
  return detail.assets
    .filter((a) => a.url.trim())
    .map((a) => ({
      id: a.id,
      url: a.url,
      thumbUrl:
        displayThumbUrl({ thumbUrl: a.thumbUrl, url: a.url }) ?? a.url,
      thumbObjectKey: a.thumbObjectKey ?? null,
      objectKey: a.objectKey,
      name: a.label || detail.name,
      kind: 'image' as const,
      source: 'product' as const,
      sku: detail.sku ?? null,
      brand: detail.category ?? null,
    }))
}

function publicScenes(set: ProductSetDetail): TemplateSceneView[] {
  return set.scenes.map((sc, i) => {
    const url = displayFullUrl({
      imageUrl: sc.imageUrl,
      thumbUrl: sc.thumbUrl,
    })
    const thumbUrl = displayThumbUrl({
      thumbUrl: sc.thumbUrl,
      imageUrl: sc.imageUrl,
    })
    return {
      id: `ps:${set.group}/${set.id}/${encodeURIComponent(sc.name || String(i))}`,
      name: sc.name || `场景 ${i + 1}`,
      url: url ?? '',
      thumbUrl: thumbUrl ?? url ?? '',
      objectKey: null,
    }
  })
}

export function MediaPickerDrawer({
  open,
  slot,
  selectedIds,
  requireToken,
  onError,
  onClose,
  onPick,
  maxSelect,
  subjectPages = false,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetRef = useRef<UploadTarget>('slot')
  const [tab, setTab] = useState<TabId>('upload')
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const [productQ, setProductQ] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [activeProduct, setActiveProduct] = useState<ProductDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [pickedShotIds, setPickedShotIds] = useState<Set<string>>(
    () => new Set(),
  )
  /** Parent product → all of its image refs (list-level select-all). */
  const [pickedProducts, setPickedProducts] = useState<Map<string, MediaRef[]>>(
    () => new Map(),
  )
  const [selectingProductId, setSelectingProductId] = useState<string | null>(
    null,
  )

  const [setQuery, setSetQuery] = useState('')
  const [templateSets, setTemplateSets] = useState<TemplateSetCard[]>(
    () => cardsFromListCache('') ?? [],
  )
  const [loadingSets, setLoadingSets] = useState(
    () => (cardsFromListCache('') ?? []).length === 0,
  )
  const [activeTemplate, setActiveTemplate] = useState<ActiveTemplate | null>(
    null,
  )
  const [loadingTemplateDetail, setLoadingTemplateDetail] = useState(false)

  const [videoTemplates, setVideoTemplates] = useState<Template[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)
  const [videoQuery, setVideoQuery] = useState('')

  const [assetKind, setAssetKind] = useState<AssetLibraryKind>('models')
  const [assetQ, setAssetQ] = useState('')
  const [subjectQ, setSubjectQ] = useState('')
  const [assetModels, setAssetModels] = useState<LibraryModelSummary[]>([])
  const [assetGarments, setAssetGarments] = useState<LibraryGarmentSummary[]>(
    [],
  )
  const [assetScenes, setAssetScenes] = useState<LibrarySceneSummary[]>([])
  const [loadingAssets, setLoadingAssets] = useState(false)
  const [subjectUpload, setSubjectUpload] = useState<PickPage | null>(null)

  const imageMode = isImagePickerSlot(slot)
  /** Videogen face slot = model library only (Seedance avatar gate). */
  const faceModelOnly = slot === 'face'
  const showAssetLibrary = imageMode && !subjectPages && !faceModelOnly
  const showSubjectPages = imageMode && (subjectPages || faceModelOnly)
  /** Model / garment entry points are the whole dialog — upload lives on those pages. */
  const subjectOnly =
    faceModelOnly ||
    (showSubjectPages &&
      (slot === 'model' ||
        slot === 'garment' ||
        slot === 'effectModel' ||
        slot === 'effectGarment'))
  /** Scene subject keeps the local-upload tab; hides product library + model/garment. */
  const sceneSubject = showSubjectPages && slot === 'effectBackground'
  const libraryKind: 'assets' | 'products' | 'templates' =
    slot === 'video' ? 'assets' : slot === 'effect' ? 'templates' : 'products'
  /** Effect / face are single-pick; shoe/apparel/ref allow multi. */
  const allowMultiple = imageMode && slot !== 'effect' && !faceModelOnly
  const pickCap =
    typeof maxSelect === 'number' && maxSelect >= 0 ? maxSelect : null
  const accept = imageMode ? 'image/*' : 'video/*'

  // Defense (A12): guest must not enter picker — gate then close (no load* spam).
  useEffect(() => {
    if (!open) return
    if (getSessionToken()) return
    try {
      requireToken()
    } catch {
      /* LoginGate opened */
    }
    onClose()
  }, [open, requireToken, onClose])

  useEffect(() => {
    if (!open) return
    const startTab: TabId =
      faceModelOnly ||
      (subjectPages && (slot === 'model' || slot === 'effectModel'))
        ? 'model'
        : subjectPages && (slot === 'garment' || slot === 'effectGarment')
          ? 'garment'
          : subjectPages && slot === 'effectBackground'
            ? 'scene'
            : slot === 'model' || slot === 'garment'
              ? 'assetLibrary'
              : 'upload'
    setTab(startTab)
    uploadTargetRef.current = 'slot'
    setSubjectUpload(null)
    setAssetKind(slot === 'garment' ? 'garments' : 'models')
    setLocalError(null)
    setUploadProgress(null)
    setActiveProduct(null)
    setActiveTemplate(null)
    setPickedShotIds(new Set())
    setPickedProducts(new Map())
    setSelectingProductId(null)
    setProductQ('')
    setSetQuery('')
    setVideoQuery('')
    setAssetQ('')
    setDragOver(false)
  }, [open, slot, subjectPages, faceModelOnly])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (subjectUpload) {
        setSubjectUpload(null)
        return
      }
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, subjectUpload])

  const loadProducts = useCallback(
    async (q: string) => {
      setLoadingProducts(true)
      setLocalError(null)
      try {
        const token = requireToken()
        const page = await fetchProducts(token, {
          q: q.trim() || undefined,
          pageSize: 48,
        })
        setProducts(page.items)
      } catch (err) {
        setLocalError(onError(err))
      } finally {
        setLoadingProducts(false)
      }
    },
    [requireToken, onError],
  )

  const loadTemplateSets = useCallback(
    async (q: string) => {
      const privHit = readCatalogCache<ImageSetsCache>('image-sets')
      const pubHit = readCatalogCache<ProductSetsCache>('product-sets')
      const privFresh = Boolean(privHit && !privHit.stale)
      const pubFresh = Boolean(pubHit && !pubHit.stale)
      const cached = cardsFromListCache(q)
      if (cached) {
        setTemplateSets(cached)
        setLoadingSets(false)
      } else {
        setLoadingSets(true)
      }
      setLocalError(null)

      const query = q.trim()
      if (query && privFresh && pubFresh) return
      if (
        !query &&
        privFresh &&
        pubFresh &&
        !privHit?.halfStale &&
        !pubHit?.halfStale
      ) {
        return
      }

      try {
        const token = requireToken()
        if (query) {
          const [priv, pub] = await Promise.all([
            fetchImageSets(token, { q: query }),
            fetchProductSets(token, { q: query }).catch(() => null),
          ])
          setTemplateSets(
            filterTemplateCards(
              [
                ...toPrivateTemplateCards(priv),
                ...(pub ? toPublicTemplateCards(pub) : []),
              ],
              query,
            ),
          )
          return
        }
        const { priv, pub } = await fetchTemplateLists(token)
        setTemplateSets(
          filterTemplateCards(
            [
              ...toPrivateTemplateCards(priv),
              ...(pub ? toPublicTemplateCards(pub) : []),
            ],
            '',
          ),
        )
      } catch (err) {
        if (!cached) {
          setLocalError(onError(err))
          setTemplateSets([])
        }
      } finally {
        setLoadingSets(false)
      }
    },
    [requireToken, onError],
  )

  const loadVideoTemplates = useCallback(
    async (q: string) => {
      const query = q.trim()
      const hit = query
        ? null
        : readCatalogCache<VideoTemplatesCache>('templates:video')
      const cached = hit
        ? hit.data.items.filter((t) => Boolean(t.previewVideoUrl?.trim()))
        : null
      if (cached) {
        setVideoTemplates(cached)
        setLoadingVideos(false)
      } else {
        setLoadingVideos(true)
      }
      setLocalError(null)
      if (hit && !hit.stale && !hit.halfStale) return
      try {
        const token = requireToken()
        const page = await fetchTemplates(token, {
          kind: 'video',
          q: query || undefined,
          pageSize: 50,
        })
        const items = page.items.filter((t) => Boolean(t.previewVideoUrl?.trim()))
        if (!query) writeCatalogCache('templates:video', { items: page.items })
        setVideoTemplates(items)
      } catch (err) {
        if (!cached) {
          setLocalError(onError(err))
          setVideoTemplates([])
        }
      } finally {
        setLoadingVideos(false)
      }
    },
    [requireToken, onError],
  )

  const loadAssetLibrary = useCallback(
    async (kind: AssetLibraryKind, q: string) => {
      setLoadingAssets(true)
      setLocalError(null)
      try {
        const token = requireToken()
        const opts = {
          q: q.trim() || undefined,
          ready: true as const,
          pageSize: 50,
        }
        if (kind === 'models') {
          const data = await fetchLibraryModels(token, opts)
          setAssetModels(data.items)
        } else {
          const data = await fetchLibraryGarments(token, opts)
          setAssetGarments(data.items)
        }
      } catch (err) {
        setLocalError(onError(err))
        if (kind === 'models') setAssetModels([])
        else setAssetGarments([])
      } finally {
        setLoadingAssets(false)
      }
    },
    [requireToken, onError],
  )

  const loadLibraryScenes = useCallback(
    async (q: string) => {
      setLoadingAssets(true)
      setLocalError(null)
      try {
        const token = requireToken()
        const data = await fetchLibraryScenes(token, {
          q: q.trim() || undefined,
          ready: true,
          pageSize: 50,
        })
        setAssetScenes(data.items)
      } catch (err) {
        setLocalError(onError(err))
        setAssetScenes([])
      } finally {
        setLoadingAssets(false)
      }
    },
    [requireToken, onError],
  )

  const pickLibraryModel = useCallback(
    async (
      summary: LibraryModelSummary,
      opts?: { page?: PickPage; single?: boolean },
    ) => {
      setLocalError(null)
      try {
        const token = requireToken()
        const detail: LibraryModelDetail = await fetchLibraryModel(
          token,
          summary.id,
        )
        const roles = new Set(['identity', 'fullbody', 'extra'])
        const refs: MediaRef[] = detail.slots
          .filter((s) => roles.has(s.role))
          .map((s) => {
            const url = displayFullUrl({
              imageUrl: s.imageUrl,
              thumbUrl: s.thumbUrl,
            })
            return {
              id: s.id,
              url: url ?? '',
              thumbUrl:
                displayThumbUrl({
                  thumbUrl: s.thumbUrl,
                  imageUrl: s.imageUrl,
                }) ??
                url ??
                '',
              objectKey: s.objectKey,
              name: `${detail.code || detail.name} · ${s.role}`,
              kind: 'image' as const,
              source: 'library-model' as const,
              libraryModelId: detail.id,
              librarySlotRole: s.role,
            }
          })
          .filter((r) => r.url)
        const preferred =
          refs.find((r) => r.librarySlotRole === 'identity') ??
          refs.find((r) => r.librarySlotRole === 'fullbody') ??
          refs[0]
        if (opts?.single || slot === 'face') {
          if (!preferred) {
            setLocalError('该模特暂无可用图片')
            return
          }
          onPick([preferred], opts?.page)
          onClose()
          return
        }
        if (!preferred) {
          setLocalError('该模特暂无可用图片')
          return
        }
        onPick([preferred], opts?.page)
        onClose()
      } catch (err) {
        setLocalError(onError(err))
      }
    },
    [requireToken, onError, onPick, onClose, slot],
  )

  const pickLibraryGarment = useCallback(
    async (summary: LibraryGarmentSummary, page?: PickPage) => {
      setLocalError(null)
      try {
        const token = requireToken()
        const detail: LibraryGarmentDetail = await fetchLibraryGarment(
          token,
          summary.id,
        )
        const primary = detail.media.find((m) => m.role === 'primary')
        const chosen = primary ? [primary] : detail.media.slice(0, 1)
        const refs: MediaRef[] = chosen
          .map((m) => {
            const url = displayFullUrl({
              imageUrl: m.imageUrl,
              thumbUrl: m.thumbUrl,
            })
            return {
              id: m.id,
              url: url ?? '',
              thumbUrl:
                displayThumbUrl({
                  thumbUrl: m.thumbUrl,
                  imageUrl: m.imageUrl,
                }) ??
                url ??
                '',
              objectKey: m.objectKey,
              name: `${detail.name} · ${m.role}`,
              kind: 'image' as const,
              source: 'library-garment' as const,
              libraryGarmentId: detail.id,
              hemNote: detail.hemNote ?? null,
            }
          })
          .filter((r) => r.url)
        if (refs.length === 0) {
          setLocalError('该服装暂无可用主图')
          return
        }
        onPick(refs, page)
        onClose()
      } catch (err) {
        setLocalError(onError(err))
      }
    },
    [requireToken, onError, onPick, onClose],
  )

  const pickLibraryScene = useCallback(
    async (summary: LibrarySceneSummary) => {
      setLocalError(null)
      try {
        if (pickCap === 0) {
          setLocalError('参考图已达当前模型上限，请先移除后再添加')
          return
        }
        const token = requireToken()
        const detail: LibrarySceneDetail = await fetchLibraryScene(
          token,
          summary.id,
        )
        const primary = detail.media.find((m) => m.role === 'primary')
        const chosen = primary ? [primary] : detail.media.slice(0, 1)
        const refs: MediaRef[] = chosen
          .map((m) => {
            const url = displayFullUrl({
              imageUrl: m.imageUrl,
              thumbUrl: m.thumbUrl,
            })
            return {
              id: m.id,
              url: url ?? '',
              thumbUrl:
                displayThumbUrl({
                  thumbUrl: m.thumbUrl,
                  imageUrl: m.imageUrl,
                }) ??
                url ??
                '',
              objectKey: m.objectKey,
              name: `${detail.name} · ${m.role}`,
              kind: 'image' as const,
              source: 'library-scene' as const,
              librarySceneId: detail.id,
            }
          })
          .filter((r) => r.url)
        if (refs.length === 0) {
          setLocalError('该场景暂无可用主图')
          return
        }
        onPick(refs)
        if (!allowMultiple) onClose()
      } catch (err) {
        setLocalError(onError(err))
      }
    },
    [requireToken, onError, onPick, onClose, allowMultiple, pickCap],
  )

  useEffect(() => {
    if (!open || !getSessionToken()) return
    if (tab === 'model' || tab === 'garment' || tab === 'scene') return
    if (tab !== 'library') return
    if (libraryKind === 'products') void loadProducts('')
    else if (libraryKind === 'templates') void loadTemplateSets('')
    else void loadVideoTemplates('')
  }, [
    open,
    tab,
    libraryKind,
    slot,
    loadProducts,
    loadTemplateSets,
    loadVideoTemplates,
  ])

  useEffect(() => {
    if (!open || !getSessionToken()) return
    if (sceneSubject && tab === 'scene') {
      void loadLibraryScenes(subjectQ)
      return
    }
    if (showSubjectPages && (tab === 'model' || tab === 'garment')) {
      void loadAssetLibrary(tab === 'model' ? 'models' : 'garments', subjectQ)
      return
    }
    if (tab !== 'assetLibrary' || !showAssetLibrary) return
    void loadAssetLibrary(assetKind, assetQ)
  }, [
    open,
    tab,
    sceneSubject,
    showSubjectPages,
    showAssetLibrary,
    assetKind,
    assetQ,
    subjectQ,
    loadAssetLibrary,
    loadLibraryScenes,
  ])

  const openProduct = async (productId: string) => {
    setLoadingDetail(true)
    setLocalError(null)
    setPickedShotIds(new Set())
    try {
      const token = requireToken()
      const detail = await fetchProductDetail(token, productId)
      setActiveProduct(detail)
    } catch (err) {
      setLocalError(onError(err))
    } finally {
      setLoadingDetail(false)
    }
  }

  const openTemplate = async (card: TemplateSetCard) => {
    const key = templateDetailKey(card)
    const hit = readCatalogDetail<ImageSetDetail | ProductSetDetail>(key)
    const apply = (data: ImageSetDetail | ProductSetDetail) => {
      if (card.source === 'private') {
        const set = data as ImageSetDetail
        setActiveTemplate({
          source: 'private',
          id: set.id,
          group: set.group,
          name: set.name,
          scenes: privateScenes(set),
        })
        return
      }
      const set = data as ProductSetDetail
      setActiveTemplate({
        source: 'public',
        id: set.id,
        group: set.group,
        name: set.name,
        scenes: publicScenes(set),
      })
    }
    if (hit) apply(hit.data)
    else {
      setActiveTemplate({
        source: card.source,
        id: card.id,
        group: card.group,
        name: card.name,
        scenes: [],
      })
    }
    if (hit && !hit.stale && !hit.halfStale) {
      setLoadingTemplateDetail(false)
      return
    }
    setLoadingTemplateDetail(!hit)
    setLocalError(null)
    try {
      const token = requireToken()
      if (card.source === 'private') {
        const set = await fetchImageSet(token, card.id)
        writeCatalogDetail(key, set)
        apply(set)
      } else {
        const set = await fetchProductSet(token, card.group, card.id)
        writeCatalogDetail(key, set)
        apply(set)
      }
    } catch (err) {
      if (!hit) setLocalError(onError(err))
    } finally {
      setLoadingTemplateDetail(false)
    }
  }

  const uploadFiles = async (
    files: FileList | File[],
    target: UploadTarget = 'slot',
  ) => {
    const multi = target === 'slot' ? allowMultiple : false
    let list = Array.from(files).filter((f) => {
      if (imageMode) return f.type.startsWith('image/')
      return f.type.startsWith('video/')
    })
    if (list.length === 0) {
      setLocalError(imageMode ? '请选择图片文件' : '请选择视频文件')
      return
    }
    let truncateHint: string | null = null
    if (!multi && list.length > 1) {
      list = list.slice(0, 1)
      truncateHint =
        target === 'model' || target === 'garment' || target === 'scene'
          ? '一次一张，已保留第一张'
          : slot === 'effect'
            ? '效果图只能上传 1 张，已保留第一张'
            : !imageMode
              ? '参考视频一次只能上传一个'
              : '该槽位只能上传 1 张，已保留第一张'
    } else if (target === 'slot' && pickCap != null && list.length > pickCap) {
      if (pickCap === 0) {
        setLocalError('参考图已达当前模型上限，请先移除后再添加')
        return
      }
      list = list.slice(0, pickCap)
      truncateHint = `当前模型最多再选 ${pickCap} 张，已截取前 ${pickCap} 张`
    }

    setUploading(true)
    setLocalError(truncateHint)
    const created: MediaRef[] = []
    try {
      const token = requireToken()
      for (let i = 0; i < list.length; i++) {
        const file = list[i]!
        setUploadProgress(`上传中 ${i + 1}/${list.length}…`)
        const uploaded = await uploadImageWithPreview(
          token,
          file,
          imageMode ? 'image' : 'video',
          {
            withPreview: imageMode,
            onProgress: (p) => {
              setUploadProgress(
                `上传中 ${i + 1}/${list.length} · ${p.percent}%`,
              )
            },
          },
        )
        const asset = await createAsset(
          token,
          {
            name: file.name,
            kind: imageMode ? 'image' : 'video',
            mimeType: uploaded.contentType,
            sizeBytes: uploaded.sizeBytes,
            objectKey: uploaded.objectKey,
            thumbObjectKey: uploaded.thumbObjectKey,
            tags: ['upload', slot],
          },
          crypto.randomUUID(),
        )
        created.push(assetToMediaRef(asset, 'upload'))
      }
      if (created.length > 0) {
        onPick(
          created,
          target === 'slot' || target === 'scene' ? undefined : target,
        )
        if (target !== 'slot') setSubjectUpload(null)
        if (!multi) onClose()
      }
      setUploadProgress(
        created.length > 0 ? `已添加 ${created.length} 个文件` : null,
      )
    } catch (err) {
      setLocalError(onError(err))
      setUploadProgress(null)
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const openFilePicker = (target: UploadTarget) => {
    if (uploading) return
    uploadTargetRef.current = target
    const input = fileInputRef.current
    if (!input) return
    input.multiple = target === 'slot' ? allowMultiple : false
    input.click()
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) void uploadFiles(files, uploadTargetRef.current)
  }

  const onDrop = (e: DragEvent, target: UploadTarget) => {
    e.preventDefault()
    setDragOver(false)
    if (uploading) return
    uploadTargetRef.current = target
    if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files, target)
  }

  const toggleShot = (id: string) => {
    setPickedShotIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const confirmProductShots = () => {
    if (!activeProduct) return
    let refs = productDetailToRefs(activeProduct).filter((r) =>
      pickedShotIds.has(r.id),
    )
    if (refs.length === 0) {
      setLocalError('请至少选择一张商品图')
      return
    }
    if (pickCap != null && refs.length > pickCap) {
      if (pickCap === 0) {
        setLocalError('参考图已达当前模型上限，请先移除后再添加')
        return
      }
      refs = refs.slice(0, pickCap)
      setLocalError(`当前模型最多再选 ${pickCap} 张，已截取前 ${pickCap} 张`)
    }
    onPick(refs)
    onClose()
  }

  const pickVideoTemplate = (tpl: Template) => {
    const ref = templateToMediaRef(tpl)
    if (!ref) {
      setLocalError('该模板暂无可用预览视频')
      return
    }
    onPick([ref])
    onClose()
  }

  const toggleWholeProduct = async (productId: string) => {
    if (pickedProducts.has(productId)) {
      setPickedProducts((prev) => {
        const next = new Map(prev)
        next.delete(productId)
        return next
      })
      return
    }
    setSelectingProductId(productId)
    setLocalError(null)
    try {
      const token = requireToken()
      const detail = await fetchProductDetail(token, productId)
      const refs = productDetailToRefs(detail)
      if (refs.length === 0) {
        setLocalError('该商品暂无图片')
        return
      }
      setPickedProducts((prev) => {
        const next = new Map(prev)
        next.set(productId, refs)
        return next
      })
    } catch (err) {
      setLocalError(onError(err))
    } finally {
      setSelectingProductId(null)
    }
  }

  const confirmWholeProducts = () => {
    let refs = [...pickedProducts.values()].flat()
    if (refs.length === 0) return
    if (pickCap != null && refs.length > pickCap) {
      if (pickCap === 0) {
        setLocalError('参考图已达当前模型上限，请先移除后再添加')
        return
      }
      refs = refs.slice(0, pickCap)
      setLocalError(`当前模型最多再选 ${pickCap} 张，已截取前 ${pickCap} 张`)
    }
    onPick(refs)
    onClose()
  }

  const wholeImageCount = [...pickedProducts.values()].reduce(
    (n, refs) => n + refs.length,
    0,
  )

  const pickTemplateScene = (sc: TemplateSceneView, page?: PickPage) => {
    const ref = sceneToMediaRef(sc)
    if (!ref) {
      setLocalError('该场景暂无可用图片')
      return
    }
    onPick([ref], page)
    onClose()
  }

  const libraryTabLabel =
    libraryKind === 'assets'
      ? '素材库'
      : libraryKind === 'templates'
        ? '模板库'
        : '商品库'

  const footer =
    tab === 'library' && libraryKind === 'products' && activeProduct ? (
      <div className={styles.footerRow}>
        <Button variant="ghost" onClick={onClose}>
          取消
        </Button>
        <Button
          onClick={confirmProductShots}
          disabled={pickedShotIds.size === 0}
        >
          添加{pickedShotIds.size > 0 ? ` (${pickedShotIds.size})` : ''}
        </Button>
      </div>
    ) : tab === 'library' &&
      libraryKind === 'products' &&
      allowMultiple &&
      wholeImageCount > 0 ? (
      <div className={styles.footerRow}>
        <Button variant="ghost" onClick={onClose}>
          取消
        </Button>
        <Button onClick={confirmWholeProducts}>
          添加 ({wholeImageCount})
        </Button>
      </div>
    ) : (
      <div className={styles.footerRow}>
        <Button variant="ghost" onClick={onClose}>
          关闭
        </Button>
      </div>
    )

  if (!open) return null

  const description = faceModelOnly
    ? '人脸必须从模特库选择（将走 Seedance 人像认证）'
    : tab === 'model'
      ? '选一位模特，或上传一张图片'
      : tab === 'garment'
        ? '选一件服装，或上传一张图片'
        : tab === 'scene'
          ? '选一张场景图，可多选；也可本地上传'
          : tab === 'assetLibrary'
            ? '从资产库选择模特成套或服装参考'
            : libraryKind === 'assets'
              ? '本地上传或从素材库选择参考视频'
              : libraryKind === 'templates'
                ? '本地上传或从模板库选择'
                : '本地上传或从商品库选择'

  const templateBrowser = (page?: PickPage) =>
    activeTemplate ? (
      <>
        <div className={styles.detailHead}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={() => setActiveTemplate(null)}
          >
            <ChevronLeft size={16} aria-hidden />
            返回
          </button>
          <h3 className={styles.detailTitle}>{activeTemplate.name}</h3>
        </div>
        {loadingTemplateDetail && activeTemplate.scenes.length === 0 ? (
          <p className={styles.empty}>加载套图场景…</p>
        ) : activeTemplate.scenes.length === 0 ? (
          <p className={styles.empty}>该套图暂无场景</p>
        ) : (
          <div className={styles.shotGrid} aria-label="模板场景">
            {activeTemplate.scenes.map((sc) => {
              const already = selectedIds.has(sc.id)
              return (
                <button
                  key={sc.id}
                  type="button"
                  className={cx(styles.shot, already && styles.shotOn)}
                  aria-label={sc.name}
                  onClick={() => pickTemplateScene(sc, page)}
                >
                  {displayThumbUrl({
                    thumbUrl: sc.thumbUrl,
                    url: sc.url,
                  }) ? (
                    <SignedMediaImg
                      objectKey={sc.objectKey}
                      src={displayThumbUrl({
                        thumbUrl: sc.thumbUrl,
                        url: sc.url,
                      })}
                      alt=""
                    />
                  ) : (
                    <span />
                  )}
                  {already ? (
                    <span className={styles.shotCheck} aria-hidden>
                      <Check size={12} />
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        )}
      </>
    ) : (
      <>
        <div className={styles.searchRow}>
          <SearchField
            value={setQuery}
            onChange={(e) => setSetQuery(e.target.value)}
            onClear={() => {
              setSetQuery('')
              void loadTemplateSets('')
            }}
            placeholder="搜索模板"
            aria-label="搜索模板"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void loadTemplateSets(setQuery)
              }
            }}
          />
        </div>
        {loadingSets && templateSets.length === 0 ? (
          <p className={styles.empty}>加载模板…</p>
        ) : templateSets.length === 0 ? (
          <p className={styles.empty}>暂无模板 — 请先在模板中心创建套图</p>
        ) : (
          <div className={styles.productGrid} aria-label="模板列表">
            {templateSets.map((s) => (
              <button
                key={`${s.source}:${s.id}`}
                type="button"
                className={styles.productCard}
                onClick={() => void openTemplate(s)}
              >
                {s.coverUrl ? (
                  <SignedMediaImg
                    className={styles.productThumb}
                    src={s.coverUrl}
                    alt=""
                  />
                ) : (
                  <span className={styles.productThumbEmpty}>
                    <ImageIcon size={18} aria-hidden />
                  </span>
                )}
                <span className={styles.productMeta}>
                  <strong>{s.name}</strong>
                  <span>{s.count} 张</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </>
    )

  const uploadDialog = subjectUpload ? (
    <div className={styles.uploadDialogLayer}>
      <Dialog
        open
        size="sm"
        title="上传图片"
        description={
          subjectUpload === 'model'
            ? '作为模特图，一次一张'
            : subjectUpload === 'scene'
              ? '作为场景图，一次一张'
              : '作为服装图，一次一张'
        }
        onClose={() => {
          setSubjectUpload(null)
          setDragOver(false)
        }}
      >
        <div
          className={cx(
            styles.dropzone,
            styles.dropzoneCompact,
            dragOver && styles.dropzoneDrag,
          )}
          role="button"
          tabIndex={0}
          aria-label="点击或拖拽上传一张图片"
          onClick={() => openFilePicker(subjectUpload)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              openFilePicker(subjectUpload)
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => onDrop(e, subjectUpload)}
        >
          <span className={styles.dropzoneIconWell} aria-hidden>
            <Upload size={26} />
          </span>
          <div className={styles.dropzoneCopy}>
            <p className={styles.dropzoneTitle}>
              {uploading
                ? '上传中…'
                : dragOver
                  ? '松开以上传'
                  : '点击或拖拽图片到此处'}
            </p>
            <p className={styles.dropzoneHint}>支持 JPG / PNG / WEBP，一次一张</p>
          </div>
          {!uploading ? (
            <span className={styles.dropzoneAction}>选择图片</span>
          ) : null}
        </div>
        {uploadProgress ? (
          <p className={styles.uploadStatus}>{uploadProgress}</p>
        ) : null}
        {localError ? <p className={styles.uploadError}>{localError}</p> : null}
      </Dialog>
    </div>
  ) : null

  return (
    <>
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-picker-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <div className={styles.heading}>
            <h2 id="media-picker-title" className={styles.title}>
              {MEDIA_PICKER_TITLE[slot]}
            </h2>
            <p className={styles.desc}>{description}</p>
          </div>
          <IconButton icon={X} aria-label="关闭" onClick={onClose} />
        </header>

        <div className={styles.body}>
          <div className={styles.tabs} role="tablist" aria-label="素材来源">
            {!subjectOnly && slot !== 'model' && slot !== 'garment' ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'upload'}
                className={cx(styles.tab, tab === 'upload' && styles.tabOn)}
                onClick={() => setTab('upload')}
              >
                本地上传
              </button>
            ) : null}
            {!subjectOnly &&
            !sceneSubject &&
            slot !== 'model' &&
            slot !== 'garment' ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'library'}
                className={cx(styles.tab, tab === 'library' && styles.tabOn)}
                onClick={() => setTab('library')}
              >
                {libraryTabLabel}
              </button>
            ) : null}
            {sceneSubject ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'scene'}
                className={cx(styles.tab, tab === 'scene' && styles.tabOn)}
                onClick={() => setTab('scene')}
              >
                场景库
              </button>
            ) : null}
            {showSubjectPages && !sceneSubject ? (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'model'}
                  className={cx(styles.tab, tab === 'model' && styles.tabOn)}
                  onClick={() => {
                    setActiveTemplate(null)
                    setTab('model')
                  }}
                >
                  模特
                </button>
                {!faceModelOnly ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'garment'}
                    className={cx(styles.tab, tab === 'garment' && styles.tabOn)}
                    onClick={() => {
                      setActiveTemplate(null)
                      setTab('garment')
                    }}
                  >
                    服装
                  </button>
                ) : null}
              </>
            ) : null}
            {showAssetLibrary ? (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'assetLibrary'}
                className={cx(
                  styles.tab,
                  tab === 'assetLibrary' && styles.tabOn,
                )}
                onClick={() => setTab('assetLibrary')}
              >
                资产库
              </button>
            ) : null}
          </div>

          {localError && !subjectUpload ? (
            <p className={styles.uploadError}>{localError}</p>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            className={styles.hiddenInput}
            accept={accept}
            multiple={allowMultiple}
            onChange={onFileChange}
            disabled={uploading}
          />

          {tab === 'upload' ? (
            <div role="tabpanel" className={styles.uploadPanel}>
              <div
                className={cx(styles.dropzone, dragOver && styles.dropzoneDrag)}
                role="button"
                tabIndex={0}
                aria-label={
                  imageMode ? '点击或拖拽上传图片' : '点击或拖拽上传视频'
                }
                onClick={() => openFilePicker('slot')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openFilePicker('slot')
                  }
                }}
                onDragEnter={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => onDrop(e, 'slot')}
              >
                <span className={styles.dropzoneIconWell} aria-hidden>
                  <Upload size={26} />
                </span>
                <div className={styles.dropzoneCopy}>
                  <p className={styles.dropzoneTitle}>
                    {uploading
                      ? '上传中…'
                      : dragOver
                        ? imageMode
                          ? '松开以上传图片'
                          : '松开以上传视频'
                        : imageMode
                          ? '点击或拖拽图片到此处'
                          : '点击或拖拽视频到此处'}
                  </p>
                  <p className={styles.dropzoneHint}>
                    {imageMode
                      ? allowMultiple
                        ? '支持 JPG / PNG / WEBP，可一次多张；上传后自动加入参考槽'
                        : '支持 JPG / PNG / WEBP；该槽位一次一张'
                      : '支持常见视频格式；一次仅一个参考视频'}
                  </p>
                </div>
                {!uploading ? (
                  <span className={styles.dropzoneAction}>
                    {imageMode ? '选择图片' : '选择视频'}
                  </span>
                ) : null}
              </div>
              {uploadProgress ? (
                <p className={styles.uploadStatus}>{uploadProgress}</p>
              ) : null}
            </div>
          ) : null}

          {tab === 'library' && libraryKind === 'products' ? (
            <div role="tabpanel">
              {activeProduct ? (
                <>
                  <div className={styles.detailHead}>
                    <button
                      type="button"
                      className={styles.backBtn}
                      onClick={() => {
                        setActiveProduct(null)
                        setPickedShotIds(new Set())
                      }}
                    >
                      <ChevronLeft size={16} aria-hidden />
                      返回
                    </button>
                    <h3 className={styles.detailTitle}>{activeProduct.name}</h3>
                    {allowMultiple && activeProduct.assets.length > 0 ? (
                      <button
                        type="button"
                        className={styles.selectAllBtn}
                        onClick={() => {
                          const ids = productDetailToRefs(activeProduct).map(
                            (r) => r.id,
                          )
                          const allOn =
                            ids.length > 0 &&
                            ids.every((id) => pickedShotIds.has(id))
                          setPickedShotIds(allOn ? new Set() : new Set(ids))
                        }}
                      >
                        {productDetailToRefs(activeProduct).every((r) =>
                          pickedShotIds.has(r.id),
                        )
                          ? '取消全选'
                          : '全选'}
                      </button>
                    ) : null}
                  </div>
                  {loadingDetail ? (
                    <p className={styles.empty}>加载商品素材…</p>
                  ) : activeProduct.assets.length === 0 ? (
                    <p className={styles.empty}>该商品暂无素材</p>
                  ) : (
                    <div className={styles.shotGrid} aria-label="商品素材">
                      {activeProduct.assets.map((shot) => {
                        const on = pickedShotIds.has(shot.id)
                        const already = selectedIds.has(shot.id)
                        return (
                          <button
                            key={shot.id}
                            type="button"
                            className={cx(styles.shot, on && styles.shotOn)}
                            aria-pressed={on}
                            aria-label={shot.label || '商品图'}
                            onClick={() => toggleShot(shot.id)}
                          >
                            {displayThumbUrl({
                              thumbUrl: shot.thumbUrl,
                              url: shot.url,
                            }) ? (
                              <SignedMediaImg
                                objectKey={
                                  shot.thumbObjectKey || shot.objectKey
                                }
                                src={displayThumbUrl({
                                  thumbUrl: shot.thumbUrl,
                                  url: shot.url,
                                })}
                                alt=""
                              />
                            ) : (
                              <span />
                            )}
                            {on || already ? (
                              <span className={styles.shotCheck} aria-hidden>
                                <Check size={12} />
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className={styles.searchRow}>
                    <SearchField
                      value={productQ}
                      onChange={(e) => setProductQ(e.target.value)}
                      onClear={() => setProductQ('')}
                      placeholder="搜索商品"
                      aria-label="搜索商品"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void loadProducts(productQ)
                        }
                      }}
                    />
                  </div>
                  {loadingProducts ? (
                    <p className={styles.empty}>加载商品…</p>
                  ) : products.length === 0 ? (
                    <p className={styles.empty}>暂无商品 — 请先在商品库上传</p>
                  ) : (
                    <div className={styles.productGrid} aria-label="商品列表">
                      {products.map((p) => {
                        const wholeOn = pickedProducts.has(p.id)
                        const selecting = selectingProductId === p.id
                        return (
                          <div
                            key={p.id}
                            className={cx(
                              styles.productCard,
                              wholeOn && styles.productCardOn,
                            )}
                          >
                            {allowMultiple ? (
                              <button
                                type="button"
                                className={cx(
                                  styles.productPick,
                                  wholeOn && styles.productPickOn,
                                )}
                                aria-pressed={wholeOn}
                                aria-label={
                                  wholeOn
                                    ? `取消选中${p.name}的全部图片`
                                    : `选中${p.name}的全部图片`
                                }
                                disabled={selecting}
                                onClick={() => void toggleWholeProduct(p.id)}
                              >
                                {wholeOn ? (
                                  <Check size={12} strokeWidth={2.5} />
                                ) : null}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={styles.productOpen}
                              onClick={() => void openProduct(p.id)}
                            >
                              {p.coverUrl ? (
                                <SignedMediaImg
                                  className={styles.productThumb}
                                  objectKey={
                                    p.coverThumbObjectKey || p.coverObjectKey
                                  }
                                  src={p.coverUrl}
                                  alt=""
                                />
                              ) : (
                                <span className={styles.productThumbEmpty}>
                                  <Package size={18} aria-hidden />
                                </span>
                              )}
                              <span className={styles.productMeta}>
                                <strong>{p.name}</strong>
                                <span>
                                  {wholeOn
                                    ? `已选全部 ${pickedProducts.get(p.id)?.length ?? p.assetCount} 张`
                                    : `${p.assetCount} 张`}
                                </span>
                              </span>
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : null}

          {tab === 'scene' && sceneSubject ? (
            <div role="tabpanel" className={styles.subjectPanel}>
              <div className={styles.subjectBar}>
                <p className={styles.subjectLabel}>快速选择场景</p>
                <Button
                  size="sm"
                  leadingIcon={<Upload size={14} />}
                  aria-label="上传场景图"
                  onClick={() => {
                    setLocalError(null)
                    setUploadProgress(null)
                    setDragOver(false)
                    setSubjectUpload('scene')
                  }}
                >
                  上传
                </Button>
              </div>
              <div className={styles.subjectScroll}>
                <div className={styles.searchRow}>
                  <SearchField
                    value={subjectQ}
                    onChange={(e) => setSubjectQ(e.target.value)}
                    onClear={() => setSubjectQ('')}
                    placeholder="搜索场景"
                    aria-label="搜索场景"
                  />
                </div>
                {loadingAssets && assetScenes.length === 0 ? (
                  <p className={styles.empty}>加载场景…</p>
                ) : assetScenes.length === 0 ? (
                  <p className={styles.empty}>
                    暂无可引用场景 — 请先在资产库「场景」登记主图
                  </p>
                ) : (
                  <div className={styles.productGrid} aria-label="场景参考">
                    {assetScenes.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={styles.productCard}
                        onClick={() => void pickLibraryScene(s)}
                      >
                        {s.coverUrl ? (
                          <SignedMediaImg
                            className={styles.productThumb}
                            src={s.coverUrl}
                            alt=""
                          />
                        ) : (
                          <span className={styles.productThumbEmpty}>
                            <ImageIcon size={18} aria-hidden />
                          </span>
                        )}
                        <span className={styles.productMeta}>
                          <strong>{s.name}</strong>
                          <span>场景</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {(tab === 'model' || tab === 'garment') && showSubjectPages ? (
            <div role="tabpanel" className={styles.subjectPanel}>
              <div className={styles.subjectBar}>
                <p className={styles.subjectLabel}>
                  {tab === 'model' ? '快速选择模特' : '快速选择服装'}
                </p>
                {!faceModelOnly ? (
                  <Button
                    size="sm"
                    leadingIcon={<Upload size={14} />}
                    aria-label={tab === 'model' ? '上传模特图' : '上传服装图'}
                    onClick={() => {
                      setLocalError(null)
                      setUploadProgress(null)
                      setDragOver(false)
                      setSubjectUpload(tab)
                    }}
                  >
                    上传
                  </Button>
                ) : null}
              </div>
              <div className={styles.subjectScroll}>
                <div className={styles.searchRow}>
                  <SearchField
                    value={subjectQ}
                    onChange={(e) => setSubjectQ(e.target.value)}
                    onClear={() => setSubjectQ('')}
                    placeholder={tab === 'model' ? '搜索模特' : '搜索服装'}
                    aria-label={tab === 'model' ? '搜索模特' : '搜索服装'}
                  />
                </div>
                {loadingAssets &&
                (tab === 'model'
                  ? assetModels.length === 0
                  : assetGarments.length === 0) ? (
                  <p className={styles.empty}>
                    {tab === 'model' ? '加载模特…' : '加载服装…'}
                  </p>
                ) : tab === 'model' ? (
                  assetModels.length === 0 ? (
                    <p className={styles.empty}>
                      暂无可引用模特 — 请先在资产库上传模特参考图
                    </p>
                  ) : (
                    <div className={styles.productGrid} aria-label="模特库">
                      {assetModels.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={styles.productCard}
                          onClick={() =>
                            void pickLibraryModel(
                              m,
                              slot === 'model' || slot === 'garment'
                                ? { page: 'model' }
                                : { page: 'model', single: true },
                            )
                          }
                        >
                          {m.coverUrl ? (
                            <SignedMediaImg
                              className={styles.productThumb}
                              src={m.coverUrl}
                              alt=""
                            />
                          ) : (
                            <span className={styles.productThumbEmpty}>
                              <ImageIcon size={18} aria-hidden />
                            </span>
                          )}
                          <span className={styles.productMeta}>
                            <strong>
                              {m.code ? `${m.code} · ` : ''}
                              {m.name}
                            </strong>
                            <span>{m.ready ? '可引用' : '缺图'}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : assetGarments.length === 0 ? (
                  <p className={styles.empty}>
                    暂无可引用服装 — 请先在资产库登记主图
                  </p>
                ) : (
                  <div className={styles.productGrid} aria-label="服装参考">
                    {assetGarments.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className={styles.productCard}
                        onClick={() => void pickLibraryGarment(g, 'garment')}
                      >
                        {g.coverUrl ? (
                          <SignedMediaImg
                            className={styles.productThumb}
                            src={g.coverUrl}
                            alt=""
                          />
                        ) : (
                          <span className={styles.productThumbEmpty}>
                            <ImageIcon size={18} aria-hidden />
                          </span>
                        )}
                        <span className={styles.productMeta}>
                          <strong>{g.name}</strong>
                          <span>{g.color || '服装'}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'library' && libraryKind === 'templates' ? (
            <div role="tabpanel">{templateBrowser()}</div>
          ) : null}

          {tab === 'library' && libraryKind === 'assets' ? (
            <div role="tabpanel">
              <div className={styles.searchRow}>
                <SearchField
                  value={videoQuery}
                  onChange={(e) => setVideoQuery(e.target.value)}
                  onClear={() => {
                    setVideoQuery('')
                    void loadVideoTemplates('')
                  }}
                  placeholder="搜索视频模板"
                  aria-label="搜索视频模板"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void loadVideoTemplates(videoQuery)
                    }
                  }}
                />
              </div>
              {loadingVideos && videoTemplates.length === 0 ? (
                <p className={styles.empty}>加载模板…</p>
              ) : videoTemplates.length === 0 ? (
                <p className={styles.empty}>
                  暂无视频模板 — 请先在模板中心添加
                </p>
              ) : (
                <div className={styles.productGrid} aria-label="视频模板">
                  {videoTemplates.map((tpl) => {
                    const on = selectedIds.has(tpl.id)
                    // Grid still only — never previewVideoUrl in <img> (MEDIA_THUMBS).
                    const thumb = displayThumbUrl({ thumbUrl: tpl.thumbUrl })
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        className={cx(
                          styles.productCard,
                          on && styles.assetRowOn,
                        )}
                        aria-label={tpl.title}
                        onClick={() => pickVideoTemplate(tpl)}
                      >
                        {thumb ? (
                          <SignedMediaImg
                            className={styles.productThumb}
                            src={thumb}
                            alt=""
                          />
                        ) : (
                          <span className={styles.productThumbEmpty}>
                            <ImageIcon size={18} aria-hidden />
                          </span>
                        )}
                        <span className={styles.productMeta}>
                          <strong>{tpl.title}</strong>
                          <span>视频模板</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'assetLibrary' && showAssetLibrary ? (
            <div role="tabpanel">
              <div className={styles.searchRow}>
                <div className={styles.assetKindRow}>
                  <Chip
                    active={assetKind === 'models'}
                    onClick={() => setAssetKind('models')}
                  >
                    模特
                  </Chip>
                  <Chip
                    active={assetKind === 'garments'}
                    onClick={() => setAssetKind('garments')}
                  >
                    服装
                  </Chip>
                </div>
                <SearchField
                  value={assetQ}
                  onChange={(e) => setAssetQ(e.target.value)}
                  onClear={() => setAssetQ('')}
                  placeholder={
                    assetKind === 'models' ? '搜索模特' : '搜索服装'
                  }
                  aria-label="搜索资产库"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void loadAssetLibrary(assetKind, assetQ)
                    }
                  }}
                />
              </div>
              {loadingAssets &&
              (assetKind === 'models'
                ? assetModels.length === 0
                : assetGarments.length === 0) ? (
                <p className={styles.empty}>加载资产库…</p>
              ) : assetKind === 'models' ? (
                assetModels.length === 0 ? (
                  <p className={styles.empty}>
                    暂无可引用模特 — 请先在资产库上传模特参考图
                  </p>
                ) : (
                  <div className={styles.productGrid} aria-label="模特库">
                    {assetModels.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={styles.productCard}
                        onClick={() => void pickLibraryModel(m)}
                      >
                        {m.coverUrl ? (
                          <SignedMediaImg
                            className={styles.productThumb}
                            src={m.coverUrl}
                            alt=""
                          />
                        ) : (
                          <span className={styles.productThumbEmpty}>
                            <ImageIcon size={18} aria-hidden />
                          </span>
                        )}
                        <span className={styles.productMeta}>
                          <strong>
                            {m.code ? `${m.code} · ` : ''}
                            {m.name}
                          </strong>
                          <span>{m.ready ? '可引用' : '缺图'}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : assetGarments.length === 0 ? (
                <p className={styles.empty}>
                  暂无可引用服装 — 请先在资产库登记主图
                </p>
              ) : (
                <div className={styles.productGrid} aria-label="服装参考">
                  {assetGarments.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={styles.productCard}
                      onClick={() => void pickLibraryGarment(g)}
                    >
                      {g.coverUrl ? (
                        <SignedMediaImg
                          className={styles.productThumb}
                          src={g.coverUrl}
                          alt=""
                        />
                      ) : (
                        <span className={styles.productThumbEmpty}>
                          <ImageIcon size={18} aria-hidden />
                        </span>
                      )}
                      <span className={styles.productMeta}>
                        <strong>{g.name}</strong>
                        <span>{g.color || '服装'}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <footer className={styles.footer}>{footer}</footer>
      </div>
    </div>
    {uploadDialog}
    </>
  )
}
