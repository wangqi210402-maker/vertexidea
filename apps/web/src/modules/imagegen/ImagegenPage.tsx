import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type {
  Asset,
  CatalogModel,
  CatalogProduct,
  EffectgenSwapMode,
} from '@vertexidea/shared'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  JOB_MAX_OUTPUTS_PHASE_A,
  defaultImageAspectRatio,
  defaultImageResolution,
  parseImageCapabilities,
} from '@vertexidea/shared'
import {
  Badge,
  Button,
  Copy,
  Image,
  Layers,
  Package,
  Page,
  Sparkles,
  Zap,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels, fetchCatalogProducts } from '../../api/catalog'
import { createJob } from '../../api/jobs'
import { fetchAssets } from '../../api/resources'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { ComposerShell } from './composer/ComposerShell'
import { effectSwapComposerSlots } from './composer/EffectSwapComposer'
import { promptComposerSlots } from './composer/PromptComposer'
import { ProductSetWall } from './gallery/ProductSetWall'
import { ProductSetWorkspace } from './product-set'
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

const WORKFLOWS: {
  id: FeatureKey
  label: string
  hint: string
  icon: typeof Image
}[] = [
  {
    id: 'one-to-one-replace',
    label: '商品替换',
    hint: '效果图换鞋',
    icon: Copy,
  },
  { id: 'product-set', label: '商品套图', hint: '多角度主图', icon: Package },
  { id: 'creative', label: '创意生图', hint: '参考 / 文生图', icon: Sparkles },
  { id: 'bg-replace', label: '背景替换', hint: '场景一键换', icon: Layers },
  { id: 'selling', label: '卖点合图', hint: '模板合成', icon: Zap },
]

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

/**
 * Imagegen shell:
 * - product-set → standalone two-pane page (no workflow tabs; back → creative)
 * - other features → Hero + ComposerShell + ProductSetWall waterfall
 */
export default function ImagegenPage({ module, featureId }: ModulePageProps) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { requireToken, onError } = useApiGuard()
  const { refreshMe } = useAuth()
  const features = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const active = features.find((f) => f.id === featureId) ?? features[0]
  const featureKey = (active?.id ?? 'one-to-one-replace') as FeatureKey
  const hero = HERO[featureKey] ?? HERO['one-to-one-replace']
  const vertexProduct = vertexProductForImagegenFeature(featureKey)
  const isReplace = isVertexProductFeature(featureKey)

  const [prompt, setPrompt] = useState('')
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [count, setCount] = useState<number>(JOB_MAX_OUTPUTS_PHASE_A)
  const submitIdempotencyKey = useRef<string | null>(null)
  const [refAsset, setRefAsset] = useState<Asset | null>(null)
  const [effectAsset, setEffectAsset] = useState<Asset | null>(null)
  const [productAssets, setProductAssets] = useState<Asset[]>([])
  const [replaceResolution, setReplaceResolution] = useState('2K')
  const [swapMode, setSwapMode] = useState<EffectgenSwapMode>('shoes')
  const [assetPickMode, setAssetPickMode] = useState<
    'ref' | 'effect' | 'product'
  >('ref')
  const [assetOpen, setAssetOpen] = useState(false)
  const [assets, setAssets] = useState<Asset[]>([])
  const [loadingAssets, setLoadingAssets] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([])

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

  const productCostHint = useMemo(() => {
    if (!vertexProduct) return null
    const quoted = catalogProducts.find((p) => p.code === vertexProduct.code)
    const points = quoted?.points ?? vertexProduct.defaultPoints
    return `约 ${points} 积分`
  }, [vertexProduct, catalogProducts])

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

  const openAssets = (mode: 'ref' | 'effect' | 'product' = 'ref') => {
    setAssetPickMode(mode)
    setAssetOpen(true)
    void loadAssets()
  }

  const composerSlots =
    isReplace && vertexProduct
      ? effectSwapComposerSlots({
          product: vertexProduct,
          effectAsset,
          productAssets,
          resolution: replaceResolution,
          swapMode,
          pending,
          costHint: productCostHint,
          onPickEffect: () => openAssets('effect'),
          onPickProduct: () => openAssets('product'),
          onClearEffect: () => setEffectAsset(null),
          onRemoveProduct: (id) =>
            setProductAssets((prev) => prev.filter((a) => a.id !== id)),
          onResolutionChange: setReplaceResolution,
          onSwapModeChange: setSwapMode,
        })
      : promptComposerSlots({
          prompt,
          onPromptChange: setPrompt,
          refAsset,
          onPickRef: () => openAssets('ref'),
          onClearRef: () => setRefAsset(null),
          catalogModels,
          modelId,
          onModelChange: setModelId,
          aspect,
          aspectOptions,
          onAspectChange: setAspect,
          resolution,
          resolutionOptions,
          onResolutionChange: setResolution,
          count,
          onCountChange: setCount,
          selectedModel,
          pending,
        })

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
      if (swapMode === 'combo' && productUrls.length < 2) {
        setError('组合商品替换至少需要两张商品图')
        return
      }
      const inputCount = 1 + productUrls.length
      if (inputCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
        setError(
          `参考图合计 ${inputCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少商品图后再试`,
        )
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
              swapMode,
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        setOk(
          `任务 ${job.id} 已排队 · 顶点替换 · 预估 ${job.costPoints} 积分（完成后结算）`,
        )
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
            templateId: null,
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
      void refreshMe()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const workflowNav = (
    <nav className={styles.workflows} aria-label="生图工作流">
      {WORKFLOWS.map((wf) => {
        const Icon = wf.icon
        const on = wf.id === featureKey
        return (
          <button
            key={wf.id}
            type="button"
            className={cx(styles.wf, on && styles.wfOn)}
            onClick={() =>
              navigate({
                pathname: `/${module.id}/${wf.id}`,
                search: searchParams.toString(),
              })
            }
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
  )

  if (featureKey === 'product-set') {
    return (
      <Page
        className={styles.pageFill}
        data-nav-enter="fade-up"
        data-nav-exit="fade"
      >
        <div className={cx(styles.root, styles.rootFill)}>
          <ProductSetWorkspace
            onBack={() =>
              navigate({
                pathname: `/${module.id}/creative`,
                search: searchParams.toString(),
              })
            }
          />
        </div>
      </Page>
    )
  }

  return (
    <Page data-nav-enter="fade-up" data-nav-exit="fade">
      <div className={styles.root}>
        <header className={styles.hero}>
          <h1 className={styles.heroTitle}>{hero.title}</h1>
          <p className={styles.heroSub}>{hero.sub}</p>
        </header>

        <ComposerShell {...composerSlots} onSubmit={(e) => void onSubmit(e)} />

        {error ? (
          <p className={cx(styles.flash, styles.flashErr)}>{error}</p>
        ) : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        {workflowNav}

        <ProductSetWall
          onConfirmScenes={({ set, scenes }) => {
            const names = scenes.map((s) => s.name).join('、')
            setPrompt((prev) => {
              const base = prev.trim()
              const hint = `按套图「${set.name}」生成：${names}`
              return base ? `${base}\n${hint}` : hint
            })
            setOk(
              `已选用「${set.name}」中 ${scenes.length} 张场景，可补充描述后开始生成`,
            )
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      </div>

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
