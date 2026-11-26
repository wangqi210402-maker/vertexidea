import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type {
  CatalogModel,
  CatalogProduct,
  EffectgenSwapMode,
} from '@vertexidea/shared'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  JOB_MAX_OUTPUTS_PHASE_A,
  WHITE_BG_ANGLE_IDS,
  WHITE_BG_DEFAULT_ROUNDS,
  buyerShowBillableCount,
  collectSourceLabels,
  creativeOutputMax,
  creativeRefMax,
  modelWhiteBillablePoseCount,
  quoteProductTier,
  whiteBgBillableAngleCount,
  defaultImageAspectRatio,
  defaultImageResolution,
  parseImageCapabilities,
  type BuyerShowResolution,
  type ModelWhiteResolution,
  type WhiteBgAngleId,
  type WhiteBgResolution,
  type ImagegenShortcutFeatureId,
} from '@vertexidea/shared'
import {
  Dialog,
  Expand,
  IconButton,
  Page,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels, fetchCatalogProducts } from '../../api/catalog'
import { ApiClientError } from '../../api/client'
import { createJob, createJobBatch } from '../../api/jobs'
import { useAuth } from '../../auth/AuthContext'
import {
  RECOVERING_MESSAGE,
  createAutoRecoverLoad,
} from '../../lib/auto-recover-load'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import { submitOriginFromEvent } from '../../shell/jobs-queue/submit-origin'
import {
  MediaPickerDrawer,
  appendUniqueMediaRef,
  mediaObjectKeys,
  mediaUrls,
  reorderMediaRefs,
  uploadSlotFiles,
  type MediaPickerSlot,
  type MediaRef,
} from '../../components/media-attach'
import { createMediaPasteHandler } from '../../lib/clipboard-media'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { ComposerShell } from './composer/ComposerShell'
import {
  buyerShowComposerSlots,
  resolveBuyerShowCount,
  type BuyerShowCountChoice,
} from './composer/BuyerShowComposer'
import { effectSwapComposerSlots } from './composer/EffectSwapComposer'
import {
  buildReplaceBatchItems,
  countReplaceBatchJobs,
} from './composer/build-replace-batch'
import {
  effectAttachEffectObjectKeys,
  effectAttachEffectUrls,
  effectAttachHasEffect,
  effectAttachUnitCount,
  effectSelectionFromSingle,
  productSetConfirmToEffectSelection,
  type EffectAttachSelection,
} from './composer/effect-attach'
import { modelWhiteComposerSlots } from './composer/ModelWhiteComposer'
import { promptComposerSlots } from './composer/PromptComposer'
import { whiteBgComposerSlots } from './composer/WhiteBgComposer'
import { ProductSetWall } from './gallery/ProductSetWall'
import { ProductSetWorkspace } from './product-set'
import { vertexProductForImagegenFeature } from './products/bind'
import { WorkflowBar } from './workflows/WorkflowBar'
import { useWorkflowSlots } from './workflows/useWorkflowSlots'
import styles from './imagegen.module.css'

type FeatureKey = ImagegenShortcutFeatureId

const HERO: Record<FeatureKey, { title: string; sub: string }> = {
  creative: {
    title: '所想即所见',
    sub: '顶点创想服务电商女鞋与鞋类商家——上传参考或口述款式、色系与场景，生成可上架的主图与详情素材。',
  },
  'product-set': {
    title: '一双鞋，出齐上架套图',
    sub: '按 1:1 / 3:4 等常用画幅，为同一款女鞋批量生成主图、侧拍与细节图。',
  },
  'one-to-one-replace': {
    title: '宝贝换新装',
    sub: '上传效果图与商品图完成换鞋。智能替换可再选模特图、服装图和场景图，上传哪一类就替换哪一类。比例跟随效果图，默认 2K 出图。',
  },
  'bg-replace': {
    title: '模特随心换',
    sub: '选择商品图和模特，服装可选。模特和服装都可以直接上传，或从模板快速选择。默认 1 次，每次一张站姿、一张坐姿，姿势由模型现写，坐姿随机坐凳子或沙发，最多 4 次。',
  },
  'buyer-show': {
    title: '同一双鞋，生成种草素材',
    sub: '上传或选择商品图，可再附模特、服装和场景。写下想要的画面并选择张数，系统按张分别写提示词再逐张生成。自动画幅为 3:4。',
  },
  'white-bg': {
    title: '白底原生照',
    sub: '上传同一型号的商品图。默认 1 次，每次按勾选角度出齐（可全选六角度）；最多 4 次，每次一套变体。',
  },
}

/**
 * Imagegen shell:
 * - product-set → standalone two-pane page (no workflow tabs; back → creative)
 * - other features → Hero + ComposerShell + ProductSetWall waterfall
 */
export default function ImagegenPage({ module, featureId }: ModulePageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { token, requireToken, onError, refuseIfNoPoints } = useApiGuard()
  const { refreshMe } = useAuth()
  const jobsQueue = useJobsQueueOptional()
  const features = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const active = features.find((f) => f.id === featureId) ?? features[0]
  const featureKey = (active?.id ?? 'one-to-one-replace') as FeatureKey
  const workflow = useWorkflowSlots(featureKey)
  const selectWorkflow = useCallback(
    (id: FeatureKey) => {
      workflow.commit(id)
      navigate({
        pathname: `/${module.id}/${id}`,
        search: searchParams.toString(),
      })
    },
    [workflow.commit, module.id, navigate, searchParams],
  )
  const hero = HERO[featureKey] ?? HERO['one-to-one-replace']
  const vertexProduct = vertexProductForImagegenFeature(featureKey)
  const isReplace = featureKey === 'one-to-one-replace'
  const isWhiteBg = featureKey === 'white-bg'
  const isModelWhite = featureKey === 'bg-replace'
  const isBuyerShow = featureKey === 'buyer-show'

  const [prompt, setPrompt] = useState('')
  const [promptOpen, setPromptOpen] = useState(false)
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [count, setCount] = useState<number>(JOB_MAX_OUTPUTS_PHASE_A)
  const submitIdempotencyKey = useRef<string | null>(null)
  /** Hero + composer — scroll target after 确认选用 (viewportMain scrolls, not window). */
  const replaceComposerFocusRef = useRef<HTMLDivElement | null>(null)
  const [refAssets, setRefAssets] = useState<MediaRef[]>([])
  const [effectSelection, setEffectSelection] =
    useState<EffectAttachSelection | null>(null)
  const [productAssets, setProductAssets] = useState<MediaRef[]>([])
  const [replaceModelAssets, setReplaceModelAssets] = useState<MediaRef[]>([])
  const [replaceGarmentAssets, setReplaceGarmentAssets] = useState<MediaRef[]>(
    [],
  )
  const [replaceBackgroundAssets, setReplaceBackgroundAssets] = useState<
    MediaRef[]
  >([])
  const [replaceResolution, setReplaceResolution] = useState('2K')
  const [whiteBgAssets, setWhiteBgAssets] = useState<MediaRef[]>([])
  const [whiteBgAngles, setWhiteBgAngles] = useState<WhiteBgAngleId[]>([
    ...WHITE_BG_ANGLE_IDS,
  ])
  const [whiteBgResolution, setWhiteBgResolution] =
    useState<WhiteBgResolution>('2K')
  const [whiteBgRounds, setWhiteBgRounds] = useState(WHITE_BG_DEFAULT_ROUNDS)
  const [modelProducts, setModelProducts] = useState<MediaRef[]>([])
  const [modelIdentity, setModelIdentity] = useState<MediaRef | null>(null)
  const [modelFullbody, setModelFullbody] = useState<MediaRef | null>(null)
  const [modelGarment, setModelGarment] = useState<MediaRef | null>(null)
  const [modelWhiteRounds, setModelWhiteRounds] = useState(1)
  const [modelWhiteResolution, setModelWhiteResolution] =
    useState<ModelWhiteResolution>('2K')
  const [buyerProducts, setBuyerProducts] = useState<MediaRef[]>([])
  const [buyerModel, setBuyerModel] = useState<MediaRef | null>(null)
  const [buyerGarment, setBuyerGarment] = useState<MediaRef | null>(null)
  const [buyerBackground, setBuyerBackground] = useState<MediaRef | null>(null)
  const [buyerAspect, setBuyerAspect] = useState('auto')
  const [buyerCountChoice, setBuyerCountChoice] =
    useState<BuyerShowCountChoice>(4)
  const [buyerCustomCount, setBuyerCustomCount] = useState('')
  const [buyerResolution, setBuyerResolution] =
    useState<BuyerShowResolution>('2K')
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
  const refMax = creativeRefMax(imageCaps)
  const outputMax = creativeOutputMax(imageCaps)

  useEffect(() => {
    if (isReplace) setPromptOpen(false)
  }, [isReplace])

  const focusReplaceComposer = useCallback(() => {
    // Shell scrolls inside Viewport.viewportMain — window.scrollTo is a no-op.
    requestAnimationFrame(() => {
      const el = replaceComposerFocusRef.current
      if (!el) return
      let node: HTMLElement | null = el.parentElement
      while (node) {
        const { overflowY } = getComputedStyle(node)
        if (
          (overflowY === 'auto' ||
            overflowY === 'scroll' ||
            overflowY === 'overlay') &&
          node.scrollHeight > node.clientHeight + 1
        ) {
          node.scrollTo({ top: 0, behavior: 'smooth' })
          return
        }
        node = node.parentElement
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [])

  const applyEffectAttachSelection = useCallback(
    (selection: EffectAttachSelection) => {
      setEffectSelection(selection)
      setError(null)
      const label =
        selection.mode === 'set'
          ? `已选用「${selection.name}」中 ${selection.members.length} 张效果图，请选择商品图后开始替换`
          : '已选用效果图，请选择商品图后开始替换'
      setOk(label)
      focusReplaceComposer()
    },
    [focusReplaceComposer],
  )

  useEffect(() => {
    const incoming = (
      location.state as { effectAttachSelection?: EffectAttachSelection } | null
    )?.effectAttachSelection
    if (!incoming || !isReplace) return
    applyEffectAttachSelection(incoming)
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: {} },
    )
  }, [
    applyEffectAttachSelection,
    isReplace,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ])

  const productCostHint = useMemo(() => {
    if (!vertexProduct) return null
    const quoted = catalogProducts.find((p) => p.code === vertexProduct.code)
    const selectedResolution = isWhiteBg
      ? whiteBgResolution
      : isModelWhite
        ? modelWhiteResolution
        : isBuyerShow
          ? buyerResolution
          : isReplace
            ? replaceResolution
            : vertexProduct.locks.defaultResolution
    const points =
      quoteProductTier({
        code: vertexProduct.code,
        points: quoted?.points ?? vertexProduct.defaultPoints,
        tiers: quoted?.tiers ?? null,
        resolution: selectedResolution,
      })?.points ??
      quoted?.points ??
      vertexProduct.defaultPoints
    if (isWhiteBg) {
      return `约 ${points * whiteBgBillableAngleCount({ angles: whiteBgAngles, rounds: whiteBgRounds })} 积分`
    }
    if (isModelWhite) {
      return `约 ${points * modelWhiteBillablePoseCount({ rounds: modelWhiteRounds })} 积分`
    }
    if (isBuyerShow) {
      const count = resolveBuyerShowCount(buyerCountChoice, buyerCustomCount)
      if (count == null) return '请填写 1–8 张'
      return `约 ${points * buyerShowBillableCount({ count })} 积分`
    }
    if (isReplace) {
      const units = Math.max(1, effectAttachUnitCount(effectSelection))
      return units > 1
        ? `约 ${points * units} 积分（${units} 张）`
        : `约 ${points} 积分`
    }
    return `约 ${points} 积分`
  }, [
    vertexProduct,
    catalogProducts,
    isWhiteBg,
    isModelWhite,
    isBuyerShow,
    isReplace,
    effectSelection,
    modelWhiteRounds,
    buyerCountChoice,
    buyerCustomCount,
    whiteBgAngles,
    whiteBgRounds,
    whiteBgResolution,
    modelWhiteResolution,
    buyerResolution,
    replaceResolution,
  ])

  const loadCatalogBody = useCallback(async () => {
    // Public catalog — guest-readable (A12); writes still requireToken.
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
  }, [token])

  const loadCatalogBodyRef = useRef(loadCatalogBody)
  loadCatalogBodyRef.current = loadCatalogBody

  useEffect(() => {
    const controller = createAutoRecoverLoad({
      load: () => loadCatalogBodyRef.current(),
      onDegradedChange: (degraded) => {
        if (degraded) setError(RECOVERING_MESSAGE)
        else
          setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    void controller.run().catch((err) => {
      // 401 on passive catalog — stay in preview; do not open LoginGate.
      if (
        err instanceof ApiClientError && err.isUnauthorized
      ) {
        setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
        setCatalogModels([])
        setCatalogProducts([])
        return
      }
      setError(onError(err))
    })
    return () => controller.dispose()
  }, [onError, token])

  useEffect(() => {
    setAspect(defaultImageAspectRatio(imageCaps))
    setResolution(defaultImageResolution(imageCaps))
    setRefAssets((prev) =>
      prev.length > refMax ? prev.slice(0, refMax) : prev,
    )
    setCount((prev) => (prev > outputMax ? outputMax : prev))
  }, [modelId, imageCaps, refMax, outputMax])

  useEffect(() => {
    if (vertexProduct) {
      setReplaceResolution(vertexProduct.locks.defaultResolution)
    }
  }, [vertexProduct])

  const openPicker = (slot: MediaPickerSlot) => {
    // Action gate (A12): browse free; opening picker requires login.
    try {
      requireToken()
    } catch {
      return
    }
    setPickSlot(slot)
    setPickerOpen(true)
  }

  const applyPickedRefs = (
    refs: MediaRef[],
    page?: 'model' | 'garment' | 'scene',
    forSlot: MediaPickerSlot = pickSlot,
  ) => {
    if (refs.length === 0) return
    if (page === 'scene') {
      if (isBuyerShow) {
        const one = refs[0]
        if (one) setBuyerBackground(one)
        setPickerOpen(false)
        return
      }
      if (isReplace) {
        setSwapMode('smart')
        setReplaceBackgroundAssets((prev) =>
          refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
        )
        return
      }
      return
    }
    if (page === 'model' || page === 'garment') {
      if (isBuyerShow) {
        const one = refs[0]
        if (!one) return
        if (page === 'model') setBuyerModel(one)
        else setBuyerGarment(one)
        setPickerOpen(false)
        return
      }
      if (isReplace) {
        setSwapMode('smart')
        const one = refs[0]
        if (!one) return
        if (page === 'model') setReplaceModelAssets([one])
        else setReplaceGarmentAssets([one])
        return
      }
      if (isModelWhite) {
        if (page === 'garment') {
          setModelGarment(refs[0] ?? null)
        } else {
          const identity =
            refs.find((item) => item.librarySlotRole === 'identity') ??
            refs[0] ??
            null
          const fullbody =
            refs.find((item) => item.librarySlotRole === 'fullbody') ??
            (identity
              ? { ...identity, librarySlotRole: 'fullbody' }
              : null)
          if (identity) setModelIdentity(identity)
          if (fullbody) setModelFullbody(fullbody)
        }
        setPickerOpen(false)
        return
      }
    }
    if (forSlot === 'effect') {
      setEffectSelection(effectSelectionFromSingle(refs[0] ?? null))
      setPickerOpen(false)
      return
    }
    if (forSlot === 'ref') {
      setRefAssets((prev) => {
        const next = refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev)
        return next.length > refMax ? next.slice(0, refMax) : next
      })
      return
    }
    if (forSlot === 'model') {
      const identity =
        refs.find((item) => item.librarySlotRole === 'identity') ??
        refs[0] ??
        null
      const fullbody =
        refs.find((item) => item.librarySlotRole === 'fullbody') ??
        (identity
          ? { ...identity, librarySlotRole: 'fullbody' }
          : null)
      if (identity) setModelIdentity(identity)
      if (fullbody) setModelFullbody(fullbody)
      setPickerOpen(false)
      return
    }
    if (forSlot === 'garment') {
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
    if (featureKey === 'buyer-show') {
      const one = refs[0] ?? null
      if (forSlot === 'effectModel' || page === 'model') {
        if (one) setBuyerModel(one)
        setPickerOpen(false)
        return
      }
      if (forSlot === 'effectGarment' || page === 'garment') {
        if (one) setBuyerGarment(one)
        setPickerOpen(false)
        return
      }
      if (forSlot === 'effectBackground' || page === 'scene') {
        if (one) setBuyerBackground(one)
        setPickerOpen(false)
        return
      }
      setBuyerProducts((prev) =>
        refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
      )
      return
    }
    const append = (prev: MediaRef[]) =>
      refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev)
    if (forSlot === 'effectModel') {
      setReplaceModelAssets(append)
      return
    }
    if (forSlot === 'effectGarment') {
      setReplaceGarmentAssets(append)
      return
    }
    if (forSlot === 'effectBackground') {
      setReplaceBackgroundAssets(append)
      return
    }
    setProductAssets(append)
  }

  /** Prefer empty 效果图, else 商品图 / 参考图 — matches click-upload priority. */
  const resolvePasteSlot = (): MediaPickerSlot => {
    if (isReplace) {
      return effectAttachHasEffect(effectSelection) ? 'product' : 'effect'
    }
    if (isWhiteBg || isModelWhite || isBuyerShow) return 'product'
    return 'ref'
  }

  const pasteMaxSelect = (slot: MediaPickerSlot): number | null => {
    if (slot === 'ref') return Math.max(0, refMax - refAssets.length)
    if (slot === 'effect') return 1
    if (isBuyerShow && slot === 'product') {
      return Math.max(
        0,
        EFFECT_STILL_MAX_INPUT_IMAGES -
          (buyerModel ? 1 : 0) -
          (buyerGarment ? 1 : 0) -
          (buyerBackground ? 1 : 0) -
          buyerProducts.length,
      )
    }
    if (isWhiteBg) {
      return Math.max(0, EFFECT_STILL_MAX_INPUT_IMAGES - whiteBgAssets.length)
    }
    if (isReplace && slot === 'product') {
      const used =
        (effectAttachHasEffect(effectSelection) ? 1 : 0) +
        productAssets.length +
        replaceModelAssets.length +
        replaceGarmentAssets.length +
        replaceBackgroundAssets.length
      return Math.max(0, EFFECT_STILL_MAX_INPUT_IMAGES - used)
    }
    return null
  }

  const onComposerPaste = createMediaPasteHandler({
    enabled: !pending && !pickerOpen,
    accept: 'image',
    onAddFiles: (files) => {
      const slot = resolvePasteSlot()
      setPickSlot(slot)
      setError(null)
      uploadSlotFiles({
        files,
        slot,
        requireToken,
        maxSelect: pasteMaxSelect(slot),
        onLocalError: setError,
        onPick: (refs) => {
          applyPickedRefs(refs, undefined, slot)
          setOk(
            slot === 'effect'
              ? '已粘贴导入效果图'
              : slot === 'ref'
                ? '已粘贴导入参考图'
                : '已粘贴导入商品图',
          )
        },
      })
    },
  })

  const selectedInPicker =
    featureKey === 'buyer-show'
      ? pickSlot === 'effectModel'
        ? new Set(buyerModel ? [buyerModel.id] : [])
        : pickSlot === 'effectGarment'
          ? new Set(buyerGarment ? [buyerGarment.id] : [])
          : pickSlot === 'effectBackground'
            ? new Set(buyerBackground ? [buyerBackground.id] : [])
            : new Set(buyerProducts.map((a) => a.id))
      : featureKey === 'bg-replace'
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
        ? new Set(
            effectSelection?.mode === 'single'
              ? [effectSelection.ref.id]
              : effectSelection?.mode === 'set'
                ? effectSelection.members.map((m) => m.id)
                : [],
          )
        : pickSlot === 'ref'
          ? new Set(refAssets.map((a) => a.id))
          : pickSlot === 'effectModel'
            ? new Set(replaceModelAssets.map((a) => a.id))
            : pickSlot === 'effectGarment'
              ? new Set(replaceGarmentAssets.map((a) => a.id))
              : pickSlot === 'effectBackground'
                ? new Set(replaceBackgroundAssets.map((a) => a.id))
                : new Set(productAssets.map((a) => a.id))

  const toggleWhiteBgAngle = (id: WhiteBgAngleId) => {
    setWhiteBgAngles((prev) => {
      const on = prev.includes(id)
      const next = on ? prev.filter((item) => item !== id) : [...prev, id]
      return WHITE_BG_ANGLE_IDS.filter((item) => next.includes(item))
    })
  }

  const detachReplaceAsset = (fromSlotId: string, id: string) => {
    if (fromSlotId === 'effect') {
      setEffectSelection((prev) =>
        prev?.mode === 'single' && prev.ref.id === id ? null : prev,
      )
      return
    }
    if (fromSlotId === 'product') {
      setProductAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'model') {
      setReplaceModelAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'garment') {
      setReplaceGarmentAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'background') {
      setReplaceBackgroundAssets((prev) => prev.filter((a) => a.id !== id))
    }
  }

  const composerSlots =
    isBuyerShow && vertexProduct
      ? buyerShowComposerSlots({
          productAssets: buyerProducts,
          model: buyerModel,
          garment: buyerGarment,
          background: buyerBackground,
          prompt,
          onPromptChange: setPrompt,
          aspectRatio: buyerAspect,
          onAspectChange: setBuyerAspect,
          countChoice: buyerCountChoice,
          onCountChoice: setBuyerCountChoice,
          customCount: buyerCustomCount,
          onCustomCount: setBuyerCustomCount,
          resolution: buyerResolution,
          onResolutionChange: setBuyerResolution,
          pending,
          costHint: productCostHint,
          onPickProduct: () => openPicker('product'),
          onPickModel: () => openPicker('effectModel'),
          onPickGarment: () => openPicker('effectGarment'),
          onPickBackground: () => openPicker('effectBackground'),
          onRemoveProduct: (id) =>
            setBuyerProducts((prev) => prev.filter((a) => a.id !== id)),
          onReorderProduct: (from, to) =>
            setBuyerProducts((prev) => reorderMediaRefs(prev, from, to)),
          onClearModel: () => setBuyerModel(null),
          onClearGarment: () => setBuyerGarment(null),
          onClearBackground: () => setBuyerBackground(null),
        })
      : isModelWhite && vertexProduct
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
          onReorderProduct: (from, to) =>
            setModelProducts((prev) => reorderMediaRefs(prev, from, to)),
          onRemoveModel: () => {
            setModelIdentity(null)
            setModelFullbody(null)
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
          onReorder: (from, to) =>
            setWhiteBgAssets((prev) => reorderMediaRefs(prev, from, to)),
        })
      : isReplace && vertexProduct
      ? effectSwapComposerSlots({
          product: vertexProduct,
          effectSelection,
          productAssets,
          modelAssets: replaceModelAssets,
          garmentAssets: replaceGarmentAssets,
          backgroundAssets: replaceBackgroundAssets,
          prompt,
          onPromptChange: setPrompt,
          resolution: replaceResolution,
          swapMode,
          pending,
          costHint: productCostHint,
          onPickEffect: () => openPicker('effect'),
          onPickProduct: () => openPicker('product'),
          onPickModel: () => openPicker('effectModel'),
          onPickGarment: () => openPicker('effectGarment'),
          onPickBackground: () => openPicker('effectBackground'),
          onClearEffect: () => setEffectSelection(null),
          onRemoveProduct: (id) =>
            setProductAssets((prev) => prev.filter((a) => a.id !== id)),
          onRemoveModel: (id) =>
            setReplaceModelAssets((prev) => prev.filter((a) => a.id !== id)),
          onRemoveGarment: (id) =>
            setReplaceGarmentAssets((prev) => prev.filter((a) => a.id !== id)),
          onRemoveBackground: (id) =>
            setReplaceBackgroundAssets((prev) =>
              prev.filter((a) => a.id !== id),
            ),
          onReorderProduct: (from, to) =>
            setProductAssets((prev) => reorderMediaRefs(prev, from, to)),
          onReorderBackground: (from, to) =>
            setReplaceBackgroundAssets((prev) =>
              reorderMediaRefs(prev, from, to),
            ),
          onReceiveEffect: (asset, fromSlotId) => {
            detachReplaceAsset(fromSlotId, asset.id)
            setEffectSelection(effectSelectionFromSingle(asset))
          },
          onReceiveProduct: (asset, fromSlotId) => {
            detachReplaceAsset(fromSlotId, asset.id)
            setProductAssets((prev) => appendUniqueMediaRef(prev, asset))
          },
          onReceiveModel: (asset, fromSlotId) => {
            detachReplaceAsset(fromSlotId, asset.id)
            setSwapMode('smart')
            setReplaceModelAssets([asset])
          },
          onReceiveGarment: (asset, fromSlotId) => {
            detachReplaceAsset(fromSlotId, asset.id)
            setSwapMode('smart')
            setReplaceGarmentAssets([asset])
          },
          onReceiveBackground: (asset, fromSlotId) => {
            detachReplaceAsset(fromSlotId, asset.id)
            setSwapMode('smart')
            setReplaceBackgroundAssets((prev) =>
              appendUniqueMediaRef(prev, asset),
            )
          },
          onResolutionChange: setReplaceResolution,
          onSwapModeChange: setSwapMode,
        })
      : promptComposerSlots({
          prompt,
          onPromptChange: setPrompt,
          refAssets,
          refMax,
          onPickRef: () => openPicker('ref'),
          onRemoveRef: (id) =>
            setRefAssets((prev) => prev.filter((a) => a.id !== id)),
          onReorderRef: (from, to) =>
            setRefAssets((prev) => reorderMediaRefs(prev, from, to)),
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
          countMax: outputMax,
          onCountChange: setCount,
          selectedModel,
          pending,
        })

  const onSubmit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return

    if (isReplace && vertexProduct) {
      if (!effectAttachHasEffect(effectSelection)) {
        setError('请选择效果图')
        return
      }
      const effectUrls = effectAttachEffectUrls(effectSelection!)
      const effectObjectKeys = effectAttachEffectObjectKeys(effectSelection!)
      // Job inputs: MediaRef.url is original; chips use mediaThumbUrl separately.
      const productUrls = mediaUrls(productAssets)
      const productImageObjectKeys = mediaObjectKeys(productAssets)
      const smart = swapMode === 'smart'
      const modelUrls = smart ? mediaUrls(replaceModelAssets) : []
      const modelImageObjectKeys = smart
        ? mediaObjectKeys(replaceModelAssets)
        : []
      const garmentUrls = smart ? mediaUrls(replaceGarmentAssets) : []
      const garmentImageObjectKeys = smart
        ? mediaObjectKeys(replaceGarmentAssets)
        : []
      const backgroundUrls = smart ? mediaUrls(replaceBackgroundAssets) : []
      const backgroundImageObjectKeys = smart
        ? mediaObjectKeys(replaceBackgroundAssets)
        : []
      if (smart) {
        if (
          productUrls.length +
            modelUrls.length +
            garmentUrls.length +
            backgroundUrls.length ===
          0
        ) {
          setError('请至少上传一张商品图、模特图、服装图或场景图')
          return
        }
      } else if (swapMode === 'combo' && productUrls.length < 2) {
        setError('组合商品替换至少需要两张商品图')
        return
      } else if (productUrls.length === 0) {
        setError('请至少选择一张商品图')
        return
      }
      const inputCount =
        1 +
        productUrls.length +
        modelUrls.length +
        garmentUrls.length +
        backgroundUrls.length
      if (inputCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
        setError(
          `参考图合计 ${inputCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少参考图后再试`,
        )
        return
      }
      if (refuseIfNoPoints()) return
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const sourceLabels = collectSourceLabels(productAssets)
        const userPrompt = prompt.trim() || undefined
        const batchItems = buildReplaceBatchItems({
          effectUrls,
          effectObjectKeys,
          productImageUrls: productUrls,
          productImageObjectKeys,
          modelImageUrls: modelUrls,
          modelImageObjectKeys,
          garmentImageUrls: garmentUrls,
          garmentImageObjectKeys,
          backgroundImageUrls: backgroundUrls,
          backgroundImageObjectKeys,
          resolution: replaceResolution,
          ratio: vertexProduct.locks.ratio,
          swapMode,
          userPrompt,
          sourceLabels: sourceLabels ?? undefined,
          feature: vertexProduct.pipeline.feature as 'effect' | 'boots',
        })
        const jobCount = countReplaceBatchJobs(effectUrls.length)
        if (batchItems.length !== jobCount || batchItems.length < 1) {
          throw new Error('效果图批次展开失败')
        }

        if (batchItems.length === 1) {
          await createJob(
            token,
            {
              module: vertexProduct.pipeline.module,
              feature: vertexProduct.pipeline.feature,
              input: batchItems[0]!.input,
            },
            idemKey,
          )
          setOk('已提交。进度和结果在右上角任务队列。')
        } else {
          const job = await createJobBatch(
            token,
            {
              module: vertexProduct.pipeline.module,
              feature: vertexProduct.pipeline.feature,
              items: batchItems,
            },
            idemKey,
          )
          const unitCount = job.expectedOutputCount || batchItems.length
          setOk(
            `已排队 1 个批次任务（${unitCount} 张）。进度和结果在右上角任务队列。`,
          )
        }
        submitIdempotencyKey.current = null
        jobsQueue?.notifyJobCreated(origin)
        void refreshMe()
      } catch (err) {
        setError(onError(err))
      } finally {
        setPending(false)
      }
      return
    }

    if (isWhiteBg && vertexProduct) {
      const imageUrls = mediaUrls(whiteBgAssets)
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
      if (refuseIfNoPoints()) return
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const sourceLabels = collectSourceLabels(whiteBgAssets)
        const job = await createJob(
          token,
          {
            module: vertexProduct.pipeline.module,
            feature: vertexProduct.pipeline.feature,
            input: {
              feature: 'white-bg',
              imageUrls,
              imageObjectKeys: mediaObjectKeys(whiteBgAssets),
              angles: whiteBgAngles,
              rounds: whiteBgRounds,
              resolution: whiteBgResolution,
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
              ...(sourceLabels ? { sourceLabels } : {}),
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

    if (isModelWhite && vertexProduct) {
      const productImageUrls = mediaUrls(modelProducts)
      if (productImageUrls.length === 0) {
        setError('请至少选择一张商品图')
        return
      }
      if (!modelIdentity?.url || !modelFullbody?.url) {
        setError('请上传一张模特图')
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
      if (refuseIfNoPoints()) return
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const sourceLabels = collectSourceLabels(modelProducts)
        const job = await createJob(
          token,
          {
            module: vertexProduct.pipeline.module,
            feature: vertexProduct.pipeline.feature,
            input: {
              feature: 'model-white',
              productImageUrls,
              productImageObjectKeys: mediaObjectKeys(modelProducts),
              identityImageUrl: modelIdentity.url,
              ...(modelIdentity.objectKey?.trim()
                ? { identityImageObjectKey: modelIdentity.objectKey.trim() }
                : {}),
              fullbodyImageUrl: modelFullbody.url,
              ...(modelFullbody.objectKey?.trim()
                ? { fullbodyImageObjectKey: modelFullbody.objectKey.trim() }
                : {}),
              ...(modelGarment?.url
                ? { garmentImageUrl: modelGarment.url }
                : {}),
              ...(modelGarment?.objectKey?.trim()
                ? { garmentImageObjectKey: modelGarment.objectKey.trim() }
                : {}),
              ...(modelGarment?.hemNote?.trim()
                ? { hemNote: modelGarment.hemNote.trim() }
                : {}),
              resolution: modelWhiteResolution,
              rounds: modelWhiteRounds,
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
              ...(sourceLabels ? { sourceLabels } : {}),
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

    if (isBuyerShow && vertexProduct) {
      const productImageUrls = mediaUrls(buyerProducts)
      const count = resolveBuyerShowCount(buyerCountChoice, buyerCustomCount)
      if (productImageUrls.length === 0) {
        setError('请至少选择一张商品图')
        return
      }
      if (count == null) {
        setError('种草素材张数仅支持 1–8')
        return
      }
      const refCount =
        productImageUrls.length +
        (buyerModel?.url ? 1 : 0) +
        (buyerGarment?.url ? 1 : 0) +
        (buyerBackground?.url ? 1 : 0)
      if (refCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
        setError(
          `参考图合计 ${refCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
        )
        return
      }
      if (refuseIfNoPoints()) return
      setPending(true)
      setError(null)
      setOk(null)
      const origin = submitOriginFromEvent(e)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const sourceLabels = collectSourceLabels(buyerProducts)
        const job = await createJob(
          token,
          {
            module: vertexProduct.pipeline.module,
            feature: vertexProduct.pipeline.feature,
            input: {
              feature: 'buyer-show',
              productImageUrls,
              productImageObjectKeys: mediaObjectKeys(buyerProducts),
              ...(buyerModel?.url ? { modelImageUrl: buyerModel.url } : {}),
              ...(buyerModel?.objectKey?.trim()
                ? { modelImageObjectKey: buyerModel.objectKey.trim() }
                : {}),
              ...(buyerGarment?.url
                ? { garmentImageUrl: buyerGarment.url }
                : {}),
              ...(buyerGarment?.objectKey?.trim()
                ? { garmentImageObjectKey: buyerGarment.objectKey.trim() }
                : {}),
              ...(buyerBackground?.url
                ? { backgroundImageUrl: buyerBackground.url }
                : {}),
              ...(buyerBackground?.objectKey?.trim()
                ? {
                    backgroundImageObjectKey: buyerBackground.objectKey.trim(),
                  }
                : {}),
              count,
              aspectRatio: buyerAspect || 'auto',
              resolution: buyerResolution,
              ...(prompt.trim() ? { userPrompt: prompt.trim() } : {}),
              ...(sourceLabels ? { sourceLabels } : {}),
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
    if (refuseIfNoPoints()) return
    setPending(true)
    setError(null)
    setOk(null)
    const origin = submitOriginFromEvent(e)
    const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
    submitIdempotencyKey.current = idemKey
    try {
      const token = requireToken()
      const sourceLabels = collectSourceLabels(refAssets)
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
            refImageUrls: mediaUrls(refAssets),
            refImageObjectKeys: mediaObjectKeys(refAssets),
            ...(sourceLabels ? { sourceLabels } : {}),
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
        <div ref={replaceComposerFocusRef}>
          <header className={styles.hero}>
            <h1 className={styles.heroTitle}>{hero.title}</h1>
            <p className={styles.heroSub}>{hero.sub}</p>
          </header>

          <ComposerShell
            {...composerSlots}
            onSubmit={(e) => void onSubmit(e)}
            onPaste={onComposerPaste}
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
        </div>
        {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
            shared Dialog / MediaPicker use position:fixed without their own portal. */}
        {isReplace
          ? null
          : createPortal(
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
                  placeholder={
                    isBuyerShow
                      ? '选填。写出想要的种草素材，例如冬天通勤、不要露正脸、在咖啡馆。提交后按张分别写提示词再逐张生成。'
                      : '描述你要的画面，可上传参考图，或纯文生图…'
                  }
                  aria-label="提示词"
                />
              </Dialog>,
              document.body,
            )}

        {error ? (
          <p className={cx(styles.flash, styles.flashErr)}>{error}</p>
        ) : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        <WorkflowBar
          ready={workflow.ready}
          pins={workflow.pins}
          visible={workflow.visible}
          featureKey={featureKey}
          onSelect={selectWorkflow}
        />

        <ProductSetWall
          onConfirmScenes={(payload) => {
            try {
              requireToken()
            } catch {
              return
            }
            const selection = productSetConfirmToEffectSelection(payload)
            if (!selection) {
              setError('所选场景缺少可用图片地址')
              return
            }
            if (!isReplace) {
              navigate(
                {
                  pathname: `/${module.id}/one-to-one-replace`,
                  search: searchParams.toString(),
                },
                { state: { effectAttachSelection: selection } },
              )
              return
            }
            applyEffectAttachSelection(selection)
          }}
        />
      </div>

      {createPortal(
        <MediaPickerDrawer
          open={pickerOpen}
          slot={pickSlot}
          selectedIds={selectedInPicker}
          requireToken={requireToken}
          onError={onError}
          onClose={() => setPickerOpen(false)}
          onPick={applyPickedRefs}
          maxSelect={
            pickSlot === 'ref'
              ? Math.max(0, refMax - refAssets.length)
              : isBuyerShow &&
                  (pickSlot === 'effectModel' ||
                    pickSlot === 'effectGarment' ||
                    pickSlot === 'effectBackground')
                ? 1
                : isBuyerShow && pickSlot === 'product'
                  ? Math.max(
                      0,
                      EFFECT_STILL_MAX_INPUT_IMAGES -
                        (buyerModel ? 1 : 0) -
                        (buyerGarment ? 1 : 0) -
                        (buyerBackground ? 1 : 0) -
                        buyerProducts.length,
                    )
                  : undefined
          }
        />,
        document.body,
      )}
    </Page>
  )
}
