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
  CatalogModel,
  CatalogProduct,
  EffectgenSwapMode,
} from '@vertexidea/shared'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  JOB_MAX_OUTPUTS_PHASE_A,
  WHITE_BG_ANGLE_IDS,
  modelWhiteBillablePoseCount,
  defaultImageAspectRatio,
  defaultImageResolution,
  parseImageCapabilities,
  type ModelWhiteResolution,
  type WhiteBgAngleId,
  type WhiteBgResolution,
} from '@vertexidea/shared'
import {
  Copy,
  Dialog,
  Expand,
  IconButton,
  Image,
  Layers,
  Package,
  Page,
  Sparkles,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels, fetchCatalogProducts } from '../../api/catalog'
import { createJob } from '../../api/jobs'
import { useAuth } from '../../auth/AuthContext'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import { submitOriginFromEvent } from '../../shell/jobs-queue/submit-origin'
import {
  MediaPickerDrawer,
  appendUniqueMediaRef,
  type MediaPickerSlot,
  type MediaRef,
} from '../../components/media-attach'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { ComposerShell } from './composer/ComposerShell'
import { effectSwapComposerSlots } from './composer/EffectSwapComposer'
import { modelWhiteComposerSlots } from './composer/ModelWhiteComposer'
import { promptComposerSlots } from './composer/PromptComposer'
import { whiteBgComposerSlots } from './composer/WhiteBgComposer'
import { ProductSetWall } from './gallery/ProductSetWall'
import { ProductSetWorkspace } from './product-set'
import { vertexProductForImagegenFeature } from './products/bind'
import styles from './imagegen.module.css'

type FeatureKey =
  | 'creative'
  | 'product-set'
  | 'one-to-one-replace'
  | 'bg-replace'
  | 'white-bg'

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
  { id: 'bg-replace', label: '白底模特', hint: '一次两张', icon: Layers },
  { id: 'white-bg', label: '白底图', hint: '六角度主图', icon: Image },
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
    title: '商品和模特，一次两张白底全身',
    sub: '选择商品图和资产库模特，服装可选。默认 1 次，每次一张站姿、一张坐白方块，最多 4 次。',
  },
  'white-bg': {
    title: '同一双鞋，出齐白底主图',
    sub: '上传同一型号的商品图。默认识图后出 45°、正面、内侧、后跟、鞋底和俯视，也可以只生成勾选的角度。',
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
  const jobsQueue = useJobsQueueOptional()
  const features = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const active = features.find((f) => f.id === featureId) ?? features[0]
  const featureKey = (active?.id ?? 'one-to-one-replace') as FeatureKey
  const hero = HERO[featureKey] ?? HERO['one-to-one-replace']
  const vertexProduct = vertexProductForImagegenFeature(featureKey)
  const isReplace = featureKey === 'one-to-one-replace'
  const isWhiteBg = featureKey === 'white-bg'
  const isModelWhite = featureKey === 'bg-replace'

  const [prompt, setPrompt] = useState('')
  const [promptOpen, setPromptOpen] = useState(false)
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [count, setCount] = useState<number>(JOB_MAX_OUTPUTS_PHASE_A)
  const submitIdempotencyKey = useRef<string | null>(null)
  const [refAsset, setRefAsset] = useState<MediaRef | null>(null)
  const [effectAsset, setEffectAsset] = useState<MediaRef | null>(null)
  const [productAssets, setProductAssets] = useState<MediaRef[]>([])
  const [replaceResolution, setReplaceResolution] = useState('2K')
  const [whiteBgAssets, setWhiteBgAssets] = useState<MediaRef[]>([])
  const [whiteBgAngles, setWhiteBgAngles] = useState<WhiteBgAngleId[]>([
    ...WHITE_BG_ANGLE_IDS,
  ])
  const [whiteBgResolution, setWhiteBgResolution] =
    useState<WhiteBgResolution>('2K')
  const [modelProducts, setModelProducts] = useState<MediaRef[]>([])
  const [modelIdentity, setModelIdentity] = useState<MediaRef | null>(null)
  const [modelFullbody, setModelFullbody] = useState<MediaRef | null>(null)
  const [modelGarment, setModelGarment] = useState<MediaRef | null>(null)
  const [modelWhiteRounds, setModelWhiteRounds] = useState(1)
  const [modelWhiteResolution, setModelWhiteResolution] =
    useState<ModelWhiteResolution>('2K')
  const [swapMode, setSwapMode] = useState<EffectgenSwapMode>('shoes')
  const [pickSlot, setPickSlot] = useState<MediaPickerSlot>('effect')
  const [pickerOpen, setPickerOpen] = useState(false)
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

  useEffect(() => {
    if (isReplace) setPromptOpen(false)
  }, [isReplace])

  const productCostHint = useMemo(() => {
    if (!vertexProduct) return null
    const quoted = catalogProducts.find((p) => p.code === vertexProduct.code)
    const points = quoted?.points ?? vertexProduct.defaultPoints
    if (isWhiteBg) {
      const n = Math.max(1, whiteBgAngles.length)
      return `约 ${points * n} 积分`
    }
    if (isModelWhite) {
      return `约 ${points * modelWhiteBillablePoseCount({ rounds: modelWhiteRounds })} 积分`
    }
    return `约 ${points} 积分`
  }, [
    vertexProduct,
    catalogProducts,
    isWhiteBg,
    isModelWhite,
    modelWhiteRounds,
    whiteBgAngles.length,
  ])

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

  const openPicker = (slot: MediaPickerSlot) => {
    setPickSlot(slot)
    setPickerOpen(true)
  }

  const applyPickedRefs = (refs: MediaRef[]) => {
    if (refs.length === 0) return
    if (pickSlot === 'effect') {
      setEffectAsset(refs[0] ?? null)
      setPickerOpen(false)
      return
    }
    if (pickSlot === 'ref') {
      setRefAsset(refs[0] ?? null)
      setPickerOpen(false)
      return
    }
    if (pickSlot === 'model') {
      const identity =
        refs.find((item) => item.librarySlotRole === 'identity') ?? null
      const fullbody =
        refs.find((item) => item.librarySlotRole === 'fullbody') ?? null
      if (identity) setModelIdentity(identity)
      if (fullbody) setModelFullbody(fullbody)
      setPickerOpen(false)
      return
    }
    if (pickSlot === 'garment') {
      setModelGarment(refs[0] ?? null)
      setPickerOpen(false)
      return
    }
    if (featureKey === 'bg-replace') {
      setModelProducts((prev) =>
        refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
      )
      return
    }
    if (featureKey === 'white-bg') {
      setWhiteBgAssets((prev) =>
        refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
      )
      return
    }
    setProductAssets((prev) =>
      refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
    )
  }

  const selectedInPicker =
    featureKey === 'bg-replace'
      ? pickSlot === 'model'
        ? new Set(
            [modelIdentity?.id, modelFullbody?.id].filter(
              (id): id is string => Boolean(id),
            ),
          )
        : pickSlot === 'garment'
          ? new Set(modelGarment ? [modelGarment.id] : [])
          : new Set(modelProducts.map((a) => a.id))
      : featureKey === 'white-bg'
      ? new Set(whiteBgAssets.map((a) => a.id))
      : pickSlot === 'effect'
        ? new Set(effectAsset ? [effectAsset.id] : [])
        : pickSlot === 'ref'
          ? new Set(refAsset ? [refAsset.id] : [])
          : new Set(productAssets.map((a) => a.id))

  const toggleWhiteBgAngle = (id: WhiteBgAngleId) => {
    setWhiteBgAngles((prev) => {
      const on = prev.includes(id)
      const next = on ? prev.filter((item) => item !== id) : [...prev, id]
      return WHITE_BG_ANGLE_IDS.filter((item) => next.includes(item))
    })
  }

  const composerSlots =
    isModelWhite && vertexProduct
      ? modelWhiteComposerSlots({
          product: vertexProduct,
          productAssets: modelProducts,
          identity: modelIdentity,
          fullbody: modelFullbody,
          garment: modelGarment,
          prompt,
          onPromptChange: setPrompt,
          rounds: modelWhiteRounds,
          onRoundsChange: setModelWhiteRounds,
          resolution: modelWhiteResolution,
          onResolutionChange: setModelWhiteResolution,
          pending,
          costHint: productCostHint,
          onPickProduct: () => openPicker('product'),
          onPickModel: () => openPicker('model'),
          onPickGarment: () => openPicker('garment'),
          onRemoveProduct: (id) =>
            setModelProducts((prev) => prev.filter((a) => a.id !== id)),
          onRemoveModel: (id) => {
            setModelIdentity((prev) => (prev?.id === id ? null : prev))
            setModelFullbody((prev) => (prev?.id === id ? null : prev))
          },
          onClearGarment: () => setModelGarment(null),
        })
      : isWhiteBg && vertexProduct
      ? whiteBgComposerSlots({
          product: vertexProduct,
          assets: whiteBgAssets,
          prompt,
          onPromptChange: setPrompt,
          angles: whiteBgAngles,
          onToggleAngle: toggleWhiteBgAngle,
          resolution: whiteBgResolution,
          onResolutionChange: setWhiteBgResolution,
          pending,
          costHint: productCostHint,
          onPick: () => openPicker('product'),
          onRemove: (id) =>
            setWhiteBgAssets((prev) => prev.filter((a) => a.id !== id)),
        })
      : isReplace && vertexProduct
      ? effectSwapComposerSlots({
          product: vertexProduct,
          effectAsset,
          productAssets,
          prompt,
          onPromptChange: setPrompt,
          resolution: replaceResolution,
          swapMode,
          pending,
          costHint: productCostHint,
          onPickEffect: () => openPicker('effect'),
          onPickProduct: () => openPicker('product'),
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
          onPickRef: () => openPicker('ref'),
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
        setError('请选择图1（效果图）')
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
      const origin = submitOriginFromEvent(e)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        await createJob(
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
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        jobsQueue?.notifyJobCreated(origin)
        setOk('已提交。进度和结果在右上角任务队列。')
        void refreshMe()
      } catch (err) {
        setError(onError(err))
      } finally {
        setPending(false)
      }
      return
    }

    if (isWhiteBg && vertexProduct) {
      const imageUrls = whiteBgAssets
        .map((a) => a.url)
        .filter((u): u is string => Boolean(u))
      if (imageUrls.length === 0) {
        setError('请至少上传一张同一型号的商品图')
        return
      }
      if (imageUrls.length > EFFECT_STILL_MAX_INPUT_IMAGES) {
        setError(
          `商品图 ${imageUrls.length} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
        )
        return
      }
      if (whiteBgAngles.length === 0) {
        setError('请至少选择一个角度')
        return
      }
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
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
              feature: 'white-bg',
              imageUrls,
              angles: whiteBgAngles,
              resolution: whiteBgResolution,
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        jobsQueue?.notifyJobCreated(origin)
        setOk(
          `已提交 ${job.expectedOutputCount} 个角度 · 预估 ${job.costPoints} 积分。进度和结果在右上角任务队列。`,
        )
        void refreshMe()
      } catch (err) {
        setError(onError(err))
      } finally {
        setPending(false)
      }
      return
    }

    if (isModelWhite && vertexProduct) {
      const productImageUrls = modelProducts
        .map((a) => a.url)
        .filter((u): u is string => Boolean(u))
      if (productImageUrls.length === 0) {
        setError('请至少选择一张商品图')
        return
      }
      if (!modelIdentity?.url || !modelFullbody?.url) {
        setError('请选择已齐套的模特（身份图 + 全身图）')
        return
      }
      const refCount =
        2 + productImageUrls.length + (modelGarment?.url ? 1 : 0)
      if (refCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
        setError(
          `参考图合计 ${refCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少商品图后再试`,
        )
        return
      }
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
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
              feature: 'model-white',
              productImageUrls,
              identityImageUrl: modelIdentity.url,
              fullbodyImageUrl: modelFullbody.url,
              ...(modelGarment?.url
                ? { garmentImageUrl: modelGarment.url }
                : {}),
              ...(modelGarment?.hemNote?.trim()
                ? { hemNote: modelGarment.hemNote.trim() }
                : {}),
              resolution: modelWhiteResolution,
              rounds: modelWhiteRounds,
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        jobsQueue?.notifyJobCreated(origin)
        setOk(
          `已提交 ${job.expectedOutputCount} 张 · 预估 ${job.costPoints} 积分。进度和结果在右上角任务队列。`,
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
    const origin = submitOriginFromEvent(e)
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
            refAssetId:
              refAsset &&
              (refAsset.source === 'upload' || refAsset.source === 'asset')
                ? refAsset.id
                : null,
            templateId: null,
            productRef: null,
            bgStyle:
              featureKey === 'bg-replace' ? 'studio-white' : undefined,
          },
        },
        idemKey,
      )
      submitIdempotencyKey.current = null
      jobsQueue?.notifyJobCreated(origin)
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

        <ComposerShell
          {...composerSlots}
          onSubmit={(e) => void onSubmit(e)}
          corner={
            isReplace ? null : (
              <IconButton
                className={styles.promptExpand}
                icon={Expand}
                aria-label="放大查看提示词"
                onClick={() => setPromptOpen(true)}
              />
            )
          }
        />
        {isReplace ? null : (
          <Dialog
            open={promptOpen}
            size="lg"
            title="提示词"
            onClose={() => setPromptOpen(false)}
          >
            <textarea
              className={styles.promptDialog}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述你要的画面，可上传参考图，或纯文生图…"
              aria-label="提示词"
            />
          </Dialog>
        )}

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

      <MediaPickerDrawer
        open={pickerOpen}
        slot={pickSlot}
        selectedIds={selectedInPicker}
        requireToken={requireToken}
        onError={onError}
        onClose={() => setPickerOpen(false)}
        onPick={applyPickedRefs}
      />
    </Page>
  )
}
