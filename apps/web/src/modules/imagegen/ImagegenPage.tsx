import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type {
  Asset,
  CatalogModel,
  CatalogProduct,
  Job,
  ProductSetSummary,
  Template,
} from '@vertexidea/shared'
import {
  JOB_MAX_OUTPUTS_PHASE_A,
  defaultImageAspectRatio,
  defaultImageResolution,
  parseImageCapabilities,
} from '@vertexidea/shared'
import {
  Badge,
  Button,
  Copy,
  Eye,
  IconButton,
  Image,
  Layers,
  MoreHorizontal,
  Package,
  Page,
  Refresh,
  SearchField,
  Select,
  Sparkles,
  Upload,
  X,
  Zap,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels, fetchCatalogProducts } from '../../api/catalog'
import { createJob, fetchJobs } from '../../api/jobs'
import {
  fetchAssets,
  fetchProductSets,
  fetchTemplates,
} from '../../api/resources'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { EffectSwapComposer } from './products/EffectSwapComposer'
import { ProductSetDetail } from './products/ProductSetDetail'
import {
  isVertexProductFeature,
  vertexProductForImagegenFeature,
} from './products/bind'
import styles from './imagegen.module.css'

type FeatureKey =
  | 'creative'
  | 'product-set'
  | 'one-to-one-replace'
  | 'bg-replace'
  | 'selling'
type GalleryTab = 'featured' | 'scene' | 'product' | 'selling' | 'mine' | 'results'
type HeightTone = 'hTall' | 'hSquare' | 'hWide' | 'hHero'

const HEIGHTS: HeightTone[] = ['hTall', 'hSquare', 'hWide', 'hHero', 'hTall', 'hSquare']

/** Phase A: server clamps to JOB_MAX_OUTPUTS_PHASE_A (1). Do not offer ghost counts. */
const COUNT_OPTIONS = [JOB_MAX_OUTPUTS_PHASE_A] as const

const WORKFLOWS: {
  id: FeatureKey
  label: string
  hint: string
  icon: typeof Image
}[] = [
  { id: 'creative', label: '创意生图', hint: '参考 / 文生图', icon: Sparkles },
  { id: 'product-set', label: '商品套图', hint: '多角度主图', icon: Package },
  {
    id: 'one-to-one-replace',
    label: '1:1替换',
    hint: '效果图换鞋',
    icon: Copy,
  },
  { id: 'bg-replace', label: '背景替换', hint: '场景一键换', icon: Layers },
  { id: 'selling', label: '卖点合图', hint: '模板合成', icon: Zap },
]

const GALLERY_TABS: { id: GalleryTab; label: string }[] = [
  { id: 'featured', label: '精选' },
  { id: 'scene', label: '场景库' },
  { id: 'product', label: '商品套图' },
  { id: 'selling', label: '卖点模板' },
  { id: 'mine', label: '我的收藏' },
  { id: 'results', label: '生成结果' },
]

const CATEGORIES = [
  { id: 'all', label: '全部类目' },
  { id: 'shoe', label: '女鞋' },
  { id: 'apparel', label: '服饰' },
  { id: 'home', label: '家居' },
] as const

type CategoryId = (typeof CATEGORIES)[number]['id']

function matchesCategory(t: Template, category: CategoryId): boolean {
  if (category === 'all') return true
  if (category === 'shoe') {
    return /靴|鞋|履/.test(t.title) || t.tags.some((x) => /鞋|靴/.test(x))
  }
  if (category === 'apparel') {
    return t.tags.includes('穿搭') || /穿|装|衣|搭/.test(t.title)
  }
  return t.tags.includes('家居') || /家居|室内/.test(t.title)
}

function parseSetQuery(raw: string | null): { group: string; id: string } | null {
  if (!raw) return null
  const i = raw.indexOf('/')
  if (i <= 0 || i >= raw.length - 1) return null
  return { group: raw.slice(0, i), id: raw.slice(i + 1) }
}

const HERO: Record<FeatureKey, { title: string; sub: string }> = {
  creative: {
    title: '女鞋上新，画面先到位',
    sub: '顶点创想服务电商女鞋与鞋类商家——上传参考或口述款式、色系与场景，生成可上架的主图与详情素材。',
  },
  'product-set': {
    title: '一双鞋，出齐上架套图',
    sub: '按 1:1 / 3:4 等常用画幅，为同一款女鞋批量生成主图、侧拍与细节图。',
  },
  'one-to-one-replace': {
    title: '效果图在，款式随心换',
    sub: '上传效果图与商品鞋图，由顶点替换完成识图与换鞋；比例跟随效果图，默认 2K 出图。',
  },
  'bg-replace': {
    title: '鞋还是那双，场景随便换',
    sub: '保留鞋面与版型细节，一键换成棚拍、街拍或节日场景，适配各投放位。',
  },
  selling: {
    title: '卖点写清楚，主图一次合成',
    sub: '把材质、版型、显瘦等核心卖点叠进模板，输出可直接上架的女鞋主图。',
  },
}

type GalleryItem = {
  id: string
  title: string
  tag?: string
  thumbUrl?: string | null
  source: 'template' | 'job'
  featureId?: string | null
  template?: Template
  job?: Job
}

function heightToneClass(index: number): string {
  const tone = HEIGHTS[index % HEIGHTS.length]!
  return styles[tone] ?? ''
}

export default function ImagegenPage({ module, featureId }: ModulePageProps) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { requireToken, onError } = useApiGuard()
  const { refreshMe } = useAuth()
  const features = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const active = features.find((f) => f.id === featureId) ?? features[0]
  const featureKey = (active?.id ?? 'creative') as FeatureKey
  const hero = HERO[featureKey] ?? HERO.creative
  const vertexProduct = vertexProductForImagegenFeature(featureKey)
  const isReplace = isVertexProductFeature(featureKey)
  const isProductSetFeature = featureKey === 'product-set'
  const activeSet = parseSetQuery(searchParams.get('set'))

  const [prompt, setPrompt] = useState('')
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState<string>('')
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [count, setCount] = useState<number>(JOB_MAX_OUTPUTS_PHASE_A)
  /** Reuse across retry of the same submit until success (Idempotency-Key contract). */
  const submitIdempotencyKey = useRef<string | null>(null)
  const [refAsset, setRefAsset] = useState<Asset | null>(null)
  const [effectAsset, setEffectAsset] = useState<Asset | null>(null)
  const [productAssets, setProductAssets] = useState<Asset[]>([])
  const [replaceResolution, setReplaceResolution] = useState('2K')
  const [assetPickMode, setAssetPickMode] = useState<
    'ref' | 'effect' | 'product'
  >('ref')
  const [assetOpen, setAssetOpen] = useState(false)
  const [assets, setAssets] = useState<Asset[]>([])
  const [loadingAssets, setLoadingAssets] = useState(false)

  const selectedModel = useMemo(
    () => catalogModels.find((m) => m.id === modelId) ?? null,
    [catalogModels, modelId],
  )
  const imageCaps = useMemo(
    () => parseImageCapabilities(selectedModel?.capabilities),
    [selectedModel?.capabilities],
  )
  const aspectOptions = imageCaps.aspectRatios ?? []
  const resolutionOptions = imageCaps.resolutions ?? []

  const [templates, setTemplates] = useState<Template[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loadingTpl, setLoadingTpl] = useState(false)
  const [loadingJobs, setLoadingJobs] = useState(false)
  const [galleryTab, setGalleryTab] = useState<GalleryTab>('featured')
  const [category, setCategory] = useState<CategoryId | string>('all')
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [preview, setPreview] = useState<GalleryItem | null>(null)
  const [productSets, setProductSets] = useState<ProductSetSummary[]>([])
  const [productSetGroups, setProductSetGroups] = useState<string[]>([])
  const [loadingSets, setLoadingSets] = useState(false)
  /** TOS aicgy sets — not seeded /mock templates. */
  const showProductSetWall =
    (isProductSetFeature || galleryTab === 'product') &&
    galleryTab !== 'results' &&
    galleryTab !== 'mine'

  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  /** Page-scoped product quotes — loaded once with models, not per feature enter. */
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([])

  const productCostHint = useMemo(() => {
    if (!vertexProduct) return null
    const quoted = catalogProducts.find((p) => p.code === vertexProduct.code)
    const points = quoted?.points ?? vertexProduct.defaultPoints
    return `约 ${points} 积分`
  }, [vertexProduct, catalogProducts])

  const loadTemplates = useCallback(async () => {
    setLoadingTpl(true)
    try {
      const token = requireToken()
      const page = await fetchTemplates(token, {
        q: query || undefined,
        kind: 'image',
        pageSize: 60,
      })
      setTemplates(
        page.items.filter(
          (t) => t.kind === 'image' || t.moduleId === 'imagegen',
        ),
      )
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingTpl(false)
    }
  }, [requireToken, onError, query])

  const loadProductSets = useCallback(async () => {
    setLoadingSets(true)
    try {
      const token = requireToken()
      const data = await fetchProductSets(token, {
        group: category === 'all' ? undefined : String(category),
        q: query || undefined,
      })
      setProductSetGroups(data.groups)
      setProductSets(data.sets)
      setError(null)
    } catch (err) {
      setError(onError(err))
      setProductSets([])
    } finally {
      setLoadingSets(false)
    }
  }, [requireToken, onError, category, query])

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true)
    try {
      const token = requireToken()
      const page = await fetchJobs(token, {
        module: isReplace ? 'effectgen' : 'imagegen',
        pageSize: 40,
      })
      setJobs(page.items)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingJobs(false)
    }
  }, [requireToken, onError, isReplace])

  const loadAssets = useCallback(async () => {
    setLoadingAssets(true)
    try {
      const token = requireToken()
      const page = await fetchAssets(token, { pageSize: 40, kind: 'image' })
      setAssets(page.items)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingAssets(false)
    }
  }, [requireToken, onError])

  const loadCatalog = useCallback(async () => {
    try {
      const token = requireToken()
      const [modelsPage, productsPage] = await Promise.all([
        fetchCatalogModels(token, 'image'),
        fetchCatalogProducts(token),
      ])
      setCatalogModels(modelsPage.items)
      setCatalogProducts(productsPage.items)
      setModelId((prev) => {
        if (prev && modelsPage.items.some((m) => m.id === prev)) return prev
        return modelsPage.items[0]?.id ?? ''
      })
    } catch (err) {
      setError(onError(err))
    }
  }, [requireToken, onError])

  useEffect(() => {
    if (showProductSetWall) return
    void loadTemplates()
  }, [loadTemplates, showProductSetWall])

  useEffect(() => {
    if (!isProductSetFeature) return
    setCategory('all')
    setGalleryTab((prev) =>
      prev === 'results' || prev === 'mine' ? prev : 'product',
    )
  }, [isProductSetFeature])

  useEffect(() => {
    if (!showProductSetWall) return
    void loadProductSets()
  }, [showProductSetWall, category, query, loadProductSets])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    setAspect(defaultImageAspectRatio(imageCaps))
    setResolution(defaultImageResolution(imageCaps))
  }, [modelId, imageCaps])

  useEffect(() => {
    if (vertexProduct) {
      setReplaceResolution(vertexProduct.locks.defaultResolution)
    }
  }, [vertexProduct])

  useEffect(() => {
    if (galleryTab === 'results') void loadJobs()
  }, [galleryTab, loadJobs])

  const items = useMemo((): GalleryItem[] => {
    if (galleryTab === 'results') {
      return jobs.flatMap((job) => {
        if (job.outputs.length === 0) {
          return [
            {
              id: job.id,
              title: `${job.feature} · ${job.status}`,
              tag: job.status,
              thumbUrl: null,
              source: 'job' as const,
              featureId: job.feature,
              job,
            },
          ]
        }
        return job.outputs.map((out) => ({
          id: `${job.id}-${out.id}`,
          title: `${job.feature} · ${out.kind}`,
          tag: job.status,
          thumbUrl: out.url ?? null,
          source: 'job' as const,
          featureId: job.feature,
          job,
        }))
      })
    }

    const q = query.trim().toLowerCase()
    return templates
      .filter((t) => {
        if (galleryTab === 'mine') return favorites.has(t.id)
        if (galleryTab === 'scene') {
          return (
            t.featureId === 'bg-replace' ||
            t.tags.some((x) => x.includes('场景') || x.includes('scene'))
          )
        }
        if (galleryTab === 'product') {
          return (
            t.featureId === 'product-set' ||
            t.tags.some((x) => x.includes('产品') || x.includes('white'))
          )
        }
        if (galleryTab === 'selling') {
          return (
            t.featureId === 'selling' ||
            t.tags.some((x) => x.includes('selling') || x.includes('卖点'))
          )
        }
        return true
      })
      .filter((t) => matchesCategory(t, (category as CategoryId) || 'all'))
      .filter((t) => {
        if (!q) return true
        return (
          t.title.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
        )
      })
      .map((t) => ({
        id: t.id,
        title: t.title,
        tag: t.tags[0],
        thumbUrl: t.thumbUrl,
        source: 'template' as const,
        featureId: t.featureId,
        template: t,
      }))
  }, [galleryTab, jobs, templates, favorites, query, category])

  const applySameStyle = (item: GalleryItem) => {
    setSelectedId(item.id)
    if (item.template) {
      const feat = (item.template.featureId ?? featureKey) as FeatureKey
      if (WORKFLOWS.some((w) => w.id === feat) && feat !== featureKey) {
        navigate(`/${module.id}/${feat}`)
      }
      setPrompt((prev) =>
        prev.trim() ? prev : `做同款：${item.template!.title}`,
      )
    } else if (item.job) {
      const input = item.job.input as { prompt?: string } | null
      if (input?.prompt) setPrompt(input.prompt)
    }
  }

  const openAssets = (mode: 'ref' | 'effect' | 'product' = 'ref') => {
    setAssetPickMode(mode)
    setAssetOpen(true)
    void loadAssets()
  }

  const onSubmit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return

    if (isReplace && vertexProduct) {
      if (!effectAsset?.url) {
        setError('请选择效果图')
        return
      }
      const productUrls = productAssets
        .map((a) => a.url)
        .filter((u): u is string => Boolean(u))
      if (productUrls.length === 0) {
        setError('请至少选择一张商品图')
        return
      }
      setPending(true)
      setError(null)
      setOk(null)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const job = await createJob(
          token,
          {
            module: vertexProduct.pipeline.module,
            feature: vertexProduct.pipeline.feature,
            input: {
              feature: vertexProduct.pipeline.feature,
              effectImageUrls: [effectAsset.url],
              productImageUrls: productUrls,
              resolution: replaceResolution,
              ratio: vertexProduct.locks.ratio,
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        setOk(
          `任务 ${job.id} 已排队 · 顶点替换 · 预估 ${job.costPoints} 积分（完成后结算）`,
        )
        setGalleryTab('results')
        void loadJobs()
        void refreshMe()
      } catch (err) {
        setError(onError(err))
      } finally {
        setPending(false)
      }
      return
    }

    if (!prompt.trim()) {
      setError('请描述你要的画面')
      return
    }
    if (!modelId) {
      setError('暂无可用图片模型（请检查通道密钥与模型开关）')
      return
    }
    setPending(true)
    setError(null)
    setOk(null)
    const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
    submitIdempotencyKey.current = idemKey
    try {
      const token = requireToken()
      const selected = items.find((x) => x.id === selectedId)
      const job = await createJob(
        token,
        {
          module: 'imagegen',
          feature: featureKey,
          input: {
            prompt: prompt.trim(),
            modelId,
            aspect: aspect || undefined,
            resolution: resolution || undefined,
            count,
            refAssetId: refAsset?.id ?? null,
            templateId: selected?.template?.id ?? null,
            productRef: refAsset?.sku ?? null,
            bgStyle:
              featureKey === 'bg-replace' ? 'studio-white' : undefined,
            sellingPoints:
              featureKey === 'selling' ? prompt.trim() : undefined,
          },
        },
        idemKey,
      )
      submitIdempotencyKey.current = null
      setOk(
        `任务 ${job.id} 已排队 · 预期 ${job.expectedOutputCount} 张 · 预估 ${job.costPoints} 积分（完成后结算）`,
      )
      setGalleryTab('results')
      void loadJobs()
      void refreshMe()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const stop = (e: MouseEvent) => e.stopPropagation()

  return (
    <Page data-nav-enter="fade-up" data-nav-exit="fade">
      <div className={styles.root}>
        <header className={styles.hero}>
          <h1 className={styles.heroTitle}>{hero.title}</h1>
          <p className={styles.heroSub}>{hero.sub}</p>
        </header>

        <div className={styles.composerWrap}>
          <form
            className={styles.composer}
            onSubmit={(e) => void onSubmit(e)}
          >
            <div className={styles.composerMain}>
              {isReplace && vertexProduct ? (
                <EffectSwapComposer
                  product={vertexProduct}
                  effectAsset={effectAsset}
                  productAssets={productAssets}
                  resolution={replaceResolution}
                  pending={pending}
                  costHint={productCostHint}
                  onPickEffect={() => openAssets('effect')}
                  onPickProduct={() => openAssets('product')}
                  onClearEffect={() => setEffectAsset(null)}
                  onRemoveProduct={(id) =>
                    setProductAssets((prev) => prev.filter((a) => a.id !== id))
                  }
                  onResolutionChange={setReplaceResolution}
                />
              ) : (
                <>
                  <div className={styles.attachStrip} aria-label="参考素材">
                    <button
                      type="button"
                      className={cx(
                        styles.attach,
                        refAsset && styles.attachHas,
                      )}
                      onClick={() => openAssets('ref')}
                      aria-label="添加参考图"
                    >
                      {refAsset?.url ? (
                        <>
                          <img src={refAsset.url} alt="" />
                          <span
                            className={styles.attachClear}
                            role="button"
                            tabIndex={0}
                            aria-label="清除参考图"
                            onClick={(e) => {
                              e.stopPropagation()
                              setRefAsset(null)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                e.stopPropagation()
                                setRefAsset(null)
                              }
                            }}
                          >
                            <X size={12} />
                          </span>
                        </>
                      ) : (
                        <span className={styles.attachMeta}>
                          <Upload size={14} />
                          <span>参考图</span>
                        </span>
                      )}
                    </button>
                  </div>

                  <textarea
                    className={styles.prompt}
                    data-prompt
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="描述你要的画面，可上传参考图，或纯文生图…"
                    rows={3}
                    aria-label="创意描述"
                  />
                  <div
                    className={styles.composerFoot}
                    role="group"
                    aria-label="生成参数"
                  >
                    {catalogModels.length > 0 ? (
                      <Select
                        id="imagegen-model"
                        className={styles.footSelect}
                        value={modelId}
                        onChange={(e) => setModelId(e.target.value)}
                        aria-label="图片模型"
                        placement="top"
                      >
                        {catalogModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {catalogModels.length > 1 &&
                            catalogModels.some(
                              (o) => o.id !== m.id && o.label === m.label,
                            )
                              ? `${m.channelTitle} · ${m.label}`
                              : m.label}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className={styles.chip}>无可用模型</span>
                    )}
                    {aspectOptions.length > 0 ? (
                      <Select
                        id="imagegen-aspect"
                        className={styles.footSelect}
                        value={aspect}
                        disabled={!modelId}
                        onChange={(e) => setAspect(e.target.value)}
                        aria-label="画幅"
                        placement="top"
                      >
                        {aspectOptions.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                    {resolutionOptions.length > 0 ? (
                      <Select
                        id="imagegen-resolution"
                        className={styles.footSelect}
                        value={resolution}
                        disabled={!modelId}
                        onChange={(e) => setResolution(e.target.value)}
                        aria-label="分辨率"
                        placement="top"
                      >
                        {resolutionOptions.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                    <Select
                      id="imagegen-count"
                      className={styles.footSelect}
                      value={String(count)}
                      onChange={(e) => setCount(Number(e.target.value))}
                      aria-label="生成张数"
                      placement="top"
                    >
                      {COUNT_OPTIONS.map((n) => (
                        <option key={n} value={String(n)}>
                          {`${n} 张`}
                        </option>
                      ))}
                    </Select>
                    <div className={styles.footRight}>
                      <span className={styles.cost}>
                        {selectedModel
                          ? `约 ${selectedModel.pricePoints} 积分`
                          : '—'}
                      </span>
                      <button
                        type="submit"
                        className={styles.go}
                        disabled={pending || !modelId}
                      >
                        <Sparkles size={15} />
                        {pending ? '提交中…' : '开始生成'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </form>
        </div>

        {error ? (
          <p className={cx(styles.flash, styles.flashErr)}>{error}</p>
        ) : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        <nav className={styles.workflows} aria-label="生图工作流">
          {WORKFLOWS.map((wf) => {
            const Icon = wf.icon
            const on = wf.id === featureKey
            return (
              <button
                key={wf.id}
                type="button"
                className={cx(styles.wf, on && styles.wfOn)}
                onClick={() => navigate(`/${module.id}/${wf.id}`)}
              >
                <span className={styles.wfIcon}>
                  <Icon size={16} />
                </span>
                <span className={styles.wfMeta}>
                  <span className={styles.wfLabel}>{wf.label}</span>
                  <span className={styles.wfHint}>{wf.hint}</span>
                </span>
              </button>
            )
          })}
        </nav>

        <div className={styles.galleryHead}>
          <div className={styles.tabs} role="tablist" aria-label="图库">
            {GALLERY_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={galleryTab === t.id}
                className={cx(styles.tab, galleryTab === t.id && styles.tabOn)}
                onClick={() => {
                  if (t.id === 'product') {
                    if (!isProductSetFeature) {
                      navigate(`/${module.id}/product-set`)
                    }
                    setGalleryTab('product')
                    return
                  }
                  if (
                    isProductSetFeature &&
                    t.id !== 'mine' &&
                    t.id !== 'results'
                  ) {
                    navigate(`/${module.id}/creative`)
                  }
                  setGalleryTab(t.id)
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className={styles.tools}>
            <IconButton
              icon={Refresh}
              aria-label="刷新"
              onClick={() => {
                if (galleryTab === 'results') void loadJobs()
                else if (showProductSetWall) void loadProductSets()
                else void loadTemplates()
              }}
            />
            <Badge tone="neutral">
              {galleryTab === 'results'
                ? loadingJobs
                  ? '刷新中…'
                  : `${items.length}`
                : showProductSetWall
                  ? loadingSets
                    ? '加载中…'
                    : `${productSets.length}`
                  : loadingTpl
                    ? '加载中…'
                    : `${items.length}`}
            </Badge>
            <div className={styles.search}>
              <SearchField
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={showProductSetWall ? '搜索套图' : '搜索画面'}
                aria-label={showProductSetWall ? '搜索套图' : '搜索画面'}
                onClear={() => setQuery('')}
              />
            </div>
            <Select
              aria-label="类目"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {showProductSetWall ? (
                <>
                  <option value="all">全部类目</option>
                  {productSetGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </>
              ) : (
                CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))
              )}
            </Select>
          </div>
        </div>

        {showProductSetWall && activeSet ? (
          <ProductSetDetail
            group={activeSet.group}
            setId={activeSet.id}
            onBack={() => {
              const next = new URLSearchParams(searchParams)
              next.delete('set')
              setSearchParams(next, { replace: true })
            }}
          />
        ) : showProductSetWall ? (
          loadingSets ? (
            <p className={styles.loading}>正在载入套图…</p>
          ) : productSets.length === 0 ? (
            <p className={styles.empty} role="status">
              {query.trim()
                ? '没有匹配的套图'
                : '暂无套图目录 — 请先运行 pnpm upload:aicgy-tos'}
            </p>
          ) : (
            <div className={styles.masonry}>
              {productSets.map((set, i) => (
                <article
                  key={`${set.group}/${set.id}`}
                  className={cx(styles.card, heightToneClass(i))}
                  style={{ animationDelay: `${Math.min(i, 14) * 28}ms` }}
                  onClick={() => {
                    const next = new URLSearchParams(searchParams)
                    next.set('set', `${set.group}/${set.id}`)
                    setSearchParams(next)
                  }}
                >
                  {set.coverUrl ? (
                    <img
                      className={styles.cardMediaImg}
                      src={set.coverUrl}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <div className={styles.cardMedia} />
                  )}
                  <div className={styles.cardMeta}>
                    <span className={styles.cardTitle}>{set.name}</span>
                    <span className={styles.cardBadge}>
                      {set.group} · {set.count} 张
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : loadingTpl && galleryTab !== 'results' ? (
          <p className={styles.loading}>正在载入场景…</p>
        ) : loadingJobs && galleryTab === 'results' ? (
          <p className={styles.loading}>正在载入结果…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty} role="status">
            {galleryTab === 'mine'
              ? '暂无收藏'
              : galleryTab === 'results'
                ? '还没有生成结果'
                : query.trim()
                  ? '没有匹配的画面'
                  : '暂无画面'}
          </p>
        ) : (
          <div className={styles.masonry}>
            {items.map((item, i) => (
              <article
                key={item.id}
                className={cx(
                  styles.card,
                  heightToneClass(i),
                  selectedId === item.id && styles.cardOn,
                )}
                style={{ animationDelay: `${Math.min(i, 14) * 28}ms` }}
                onClick={() => applySameStyle(item)}
              >
                {item.thumbUrl ? (
                  <img
                    className={styles.cardMediaImg}
                    src={item.thumbUrl}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <div className={styles.cardMedia} />
                )}

                <div className={styles.actions} onClick={stop}>
                  <button
                    type="button"
                    className={cx(styles.act, styles.actPrimary)}
                    onClick={() => applySameStyle(item)}
                  >
                    做同款
                  </button>
                  <button
                    type="button"
                    className={styles.act}
                    onClick={() => setPreview(item)}
                  >
                    <Eye size={13} />
                    预览
                  </button>
                  <button
                    type="button"
                    className={cx(styles.act, styles.actIcon)}
                    aria-label="更多"
                    onClick={() => {
                      if (item.template) {
                        setFavorites((prev) => {
                          const next = new Set(prev)
                          if (next.has(item.id)) next.delete(item.id)
                          else next.add(item.id)
                          return next
                        })
                      } else if (item.job) {
                        navigate('/jobs')
                      }
                    }}
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>

                <div className={styles.scrim}>
                  <h3 className={styles.title}>{item.title}</h3>
                  {item.tag ? (
                    <span className={styles.glass}>{item.tag}</span>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {preview ? (
        <div
          className={styles.preview}
          role="dialog"
          aria-modal="true"
          aria-label="预览"
          onClick={() => setPreview(null)}
        >
          <div
            className={styles.previewCard}
            onClick={(e) => e.stopPropagation()}
          >
            {preview.thumbUrl ? (
              <img
                className={styles.previewImg}
                src={preview.thumbUrl}
                alt=""
              />
            ) : (
              <div className={styles.previewImg} />
            )}
            <div className={styles.previewBar}>
              <div>
                <strong>{preview.title}</strong>
                {preview.tag ? <span> · {preview.tag}</span> : null}
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  applySameStyle(preview)
                  setPreview(null)
                }}
              >
                做同款
              </Button>
              <IconButton
                className={styles.previewClose}
                icon={X}
                aria-label="关闭预览"
                onClick={() => setPreview(null)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {assetOpen ? (
        <div
          className={styles.drawer}
          role="dialog"
          aria-modal="true"
          aria-label={
            assetPickMode === 'effect'
              ? '选择效果图'
              : assetPickMode === 'product'
                ? '选择商品图'
                : '选择参考图'
          }
          onClick={() => setAssetOpen(false)}
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className={styles.drawerTitle}>
              {assetPickMode === 'effect'
                ? '选择效果图'
                : assetPickMode === 'product'
                  ? '选择商品图'
                  : '选择参考图'}
            </h2>
            {loadingAssets ? (
              <p className={styles.loading}>加载素材…</p>
            ) : assets.length === 0 ? (
              <p className={styles.empty} role="status">
                暂无素材
              </p>
            ) : (
              <div className={styles.assetList}>
                {assets.map((a) => {
                  const selected =
                    assetPickMode === 'effect'
                      ? effectAsset?.id === a.id
                      : assetPickMode === 'product'
                        ? productAssets.some((p) => p.id === a.id)
                        : refAsset?.id === a.id
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={cx(
                        styles.assetRow,
                        selected && styles.assetRowOn,
                      )}
                      onClick={() => {
                        if (assetPickMode === 'effect') {
                          setEffectAsset(a)
                        } else if (assetPickMode === 'product') {
                          setProductAssets((prev) =>
                            prev.some((p) => p.id === a.id)
                              ? prev
                              : [...prev, a],
                          )
                        } else {
                          setRefAsset(a)
                        }
                        setAssetOpen(false)
                      }}
                    >
                      {a.url ? <img src={a.url} alt="" /> : <span />}
                      <div>
                        <strong>{a.name}</strong>
                        <span>{a.sku ?? a.kind}</span>
                      </div>
                      {selected ? <Badge tone="accent">已选</Badge> : null}
                    </button>
                  )
                })}
              </div>
            )}
            <Button variant="ghost" onClick={() => setAssetOpen(false)}>
              关闭
            </Button>
          </div>
        </div>
      ) : null}
    </Page>
  )
}
