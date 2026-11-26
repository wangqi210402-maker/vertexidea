import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import type { CatalogModel, Template } from '@vertexidea/shared'
import {
  collectSourceLabels,
  creativeVideogenRefMax,
  defaultVideoAspectRatio,
  defaultVideoDuration,
  defaultVideoResolution,
  isApimartSeedance25ModelKey,
  isApimartWan30ModelKey,
  parseVideoCapabilities,
  referenceVideoTrimBounds,
  SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC,
  videoDurationRange,
  type TrimRange,
} from '@vertexidea/shared'
import {
  Button,
  ChevronDown,
  Dialog,
  Expand,
  Grid,
  IconButton,
  Layers,
  Page,
  Select,
  Slider,
  Sparkles,
  Upload,
  User,
  Video,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels } from '../../api/catalog'
import { ApiClientError } from '../../api/client'
import { createJob } from '../../api/jobs'
import { trimMedia } from '../../api/media'
import { useAuth } from '../../auth/AuthContext'
import {
  RECOVERING_MESSAGE,
  createAutoRecoverLoad,
} from '../../lib/auto-recover-load'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import { submitOriginFromEvent } from '../../shell/jobs-queue/submit-origin'
import {
  MediaAttachSlot,
  MediaPickerDrawer,
  appendUniqueMediaRef,
  assetToMediaRef,
  catalogAssetIds,
  mediaObjectKeys,
  mediaUrls,
  reorderMediaRefs,
  templateToMediaRef,
  uploadSlotFiles,
  type MediaPickerSlot,
  type MediaRef,
} from '../../components/media-attach'
import { createMediaPasteHandler } from '../../lib/clipboard-media'
import { isUploadImage } from '../../lib/collect-upload-images'

const VIDEO_DRAG_GROUP = 'videogen-swap'
import { useApiGuard } from '../../hooks/useApiGuard'
import { channelQuoteLabel } from '../jobs/channel-quote-label'
import type { ModulePageProps } from '../../registry'
import { VideoTemplateWall } from './gallery/VideoTemplateWall'
import { probeVideoDurationMs } from './probe-video-duration'
import { VideoTrimDialog } from './trim/VideoTrimDialog'
import { templateDurationSec } from './templates/template-duration'
import styles from './videogen.module.css'

const QUICK = [
  {
    id: 'swap',
    label: '虚拟换鞋',
    hint: '参考片换鞋面',
    icon: Video,
    prompt: '',
  },
  {
    id: 'creative',
    label: '创意成片',
    hint: '模型参数直出',
    icon: Sparkles,
    prompt: '',
  },
] as const

const HERO = {
  title: '一键换出你想要的视频',
  sub: '顶点创想为电商女鞋短视频而生——上传鞋子图或参考片，描述运镜、节奏与卖点即可成片。',
} as const

const HERO_CREATIVE = {
  title: '你的想法 我来实现',
  sub: '选模型、调画幅与时长，输入描述即可生成。不做换鞋包装，按模型本身的能力出片。',
} as const

function referenceTooLongMessage(input: {
  modelLabel: string
  sec: number
  limit: number
  offerSeedance: boolean
}): string {
  const base = `参考视频约 ${input.sec} 秒，超过 ${input.modelLabel} 的 ${input.limit} 秒上限。请裁剪到 ${input.limit} 秒以内后再上传`
  return input.offerSeedance ? `${base}，或改用 Seedance 2.5。` : `${base}。`
}

function formatDurationOptionLabel(seconds: number): string {
  if (seconds === -1) return '自动'
  return `${seconds} 秒`
}

/** Display-only Chinese labels; wire values stay catalog enums. */
function formatAspectLabel(value: string): string {
  const key = value.trim().toLowerCase()
  const known: Record<string, string> = {
    adaptive: '自适应',
    auto: '自动',
    '16:9': '横屏 16:9',
    '9:16': '竖屏 9:16',
    '1:1': '方形 1:1',
    '4:3': '横屏 4:3',
    '3:4': '竖屏 3:4',
    '21:9': '超宽 21:9',
    '3:2': '横屏 3:2',
    '2:3': '竖屏 2:3',
  }
  return known[key] ?? known[value.trim()] ?? value
}

function formatResolutionLabel(value: string): string {
  const key = value.trim().toLowerCase()
  const known: Record<string, string> = {
    '480p': '标清 480',
    '720p': '高清 720',
    '1080p': '全高清 1080',
    '2k': '超清',
    '4k': '超高清',
  }
  return known[key] ?? value.replace(/p$/i, '')
}

export default function VideogenPage({
  module,
  featureId,
}: ModulePageProps) {
  const navigate = useNavigate()
  const isCreative = featureId === 'creative'
  const { token, requireToken, onError, refuseIfNoPoints } = useApiGuard()
  const { refreshMe } = useAuth()
  const jobsQueue = useJobsQueueOptional()

  const [prompt, setPrompt] = useState('')
  const [promptOpen, setPromptOpen] = useState(false)
  const [replaceMode, setReplaceMode] = useState<'shoe' | 'smart'>('shoe')
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [duration, setDuration] = useState<number | ''>('')
  const [durationOpen, setDurationOpen] = useState(false)
  /** Last positive seconds, used when the model has no default yet. */
  const durationHoldRef = useRef(5)
  const durationPopRef = useRef<HTMLDivElement | null>(null)
  const [generateAudio, setGenerateAudio] = useState(false)
  const [shoeAssets, setShoeAssets] = useState<MediaRef[]>([])
  const [refAssets, setRefAssets] = useState<MediaRef[]>([])
  const [apparelAssets, setApparelAssets] = useState<MediaRef[]>([])
  const [faceAssets, setFaceAssets] = useState<MediaRef[]>([])
  const [backgroundAssets, setBackgroundAssets] = useState<MediaRef[]>([])
  const [videoAsset, setVideoAsset] = useState<MediaRef | null>(null)
  const [pickSlot, setPickSlot] = useState<MediaPickerSlot>('shoe')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectedTpl, setSelectedTpl] = useState<Template | null>(null)
  const [quickId, setQuickId] = useState<string | null>('swap')
  const [pending, setPending] = useState(false)
  const submitIdempotencyKey = useRef<string | null>(null)
  /** Hero + composer — scroll target after 做同款 (viewportMain scrolls, not window). */
  const composerFocusRef = useRef<HTMLDivElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [limitOpen, setLimitOpen] = useState(false)
  const [trimOpen, setTrimOpen] = useState(false)
  const [trimPending, setTrimPending] = useState(false)
  const [trimError, setTrimError] = useState<string | null>(null)
  const limitKeyRef = useRef('')

  const selectedModel = useMemo(
    () => catalogModels.find((m) => m.id === modelId) ?? null,
    [catalogModels, modelId],
  )
  const videoCaps = useMemo(
    () => parseVideoCapabilities(selectedModel?.capabilities),
    [selectedModel?.capabilities],
  )
  const aspectOptions = videoCaps.aspectRatios ?? []
  const resolutionOptions = videoCaps.resolutions ?? []
  const durationRange = videoDurationRange(videoCaps)
  const creativeDurationSec =
    typeof duration === 'number' && duration > 0
      ? duration
      : (durationRange?.min ?? durationHoldRef.current)
  const audioCapable = videoCaps.generateAudio === true
  const refMax = creativeVideogenRefMax(videoCaps)
  const seedance25 = Boolean(
    selectedModel && isApimartSeedance25ModelKey(selectedModel.modelKey),
  )
  const wan30 = Boolean(
    selectedModel && isApimartWan30ModelKey(selectedModel.modelKey),
  )
  const seedanceModel = useMemo(
    () =>
      catalogModels.find((m) => isApimartSeedance25ModelKey(m.modelKey)) ??
      null,
    [catalogModels],
  )
  const measuredSec =
    videoAsset?.durationMs && videoAsset.durationMs > 0
      ? Math.max(1, Math.round(videoAsset.durationMs / 1000))
      : undefined
  const rawDurationSec =
    videoAsset?.durationMs && videoAsset.durationMs > 0
      ? videoAsset.durationMs / 1000
      : 0
  const trimBounds =
    !isCreative && selectedModel
      ? referenceVideoTrimBounds({
          modelKey: selectedModel.modelKey,
          maxReferenceVideoDurationSec: videoCaps.maxReferenceVideoDurationSec,
        })
      : null
  const refTooLong =
    trimBounds != null &&
    measuredSec != null &&
    measuredSec > trimBounds.maxSec
  const offerSeedance =
    wan30 &&
    seedanceModel != null &&
    measuredSec != null &&
    measuredSec <= SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC
  const limitMessage =
    refTooLong && measuredSec != null && trimBounds
      ? referenceTooLongMessage({
          modelLabel: selectedModel?.label ?? '当前模型',
          sec: measuredSec,
          limit: trimBounds.maxSec,
          offerSeedance,
        })
      : null
  const hero = isCreative ? HERO_CREATIVE : HERO

  const loadCatalogBody = useCallback(async () => {
    const page = await fetchCatalogModels(token, 'video')
    setCatalogModels(page.items)
    setModelId((prev) => {
      if (prev && page.items.some((m) => m.id === prev)) return prev
      return page.items[0]?.id ?? ''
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
      if (err instanceof ApiClientError && err.isUnauthorized) {
        setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
        setCatalogModels([])
        return
      }
      setError(onError(err))
    })
    return () => controller.dispose()
  }, [onError, token])

  useEffect(() => {
    setAspect(defaultVideoAspectRatio(videoCaps))
    setResolution(defaultVideoResolution(videoCaps))
    const picked = defaultVideoDuration(videoCaps)
    const nextDuration =
      picked != null && picked > 0
        ? picked
        : (videoDurationRange(videoCaps)?.min ?? '')
    if (typeof nextDuration === 'number' && nextDuration > 0) {
      durationHoldRef.current = nextDuration
    }
    setDuration(nextDuration)
    setGenerateAudio(
      audioCapable ? videoCaps.defaultGenerateAudio !== false : false,
    )
  }, [modelId, videoCaps, audioCapable])

  useEffect(() => {
    if (!durationOpen) return
    const onDoc = (e: MouseEvent) => {
      if (!durationPopRef.current?.contains(e.target as Node)) {
        setDurationOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDurationOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [durationOpen])

  useEffect(() => {
    if (!refTooLong || limitMessage == null) {
      limitKeyRef.current = ''
      setLimitOpen(false)
      setError((prev) =>
        prev != null && prev.includes('秒上限') ? null : prev,
      )
      return
    }
    setError(limitMessage)
    const key = `${modelId}:${videoAsset?.id ?? ''}:${measuredSec}`
    if (limitKeyRef.current === key) return
    limitKeyRef.current = key
    if (!trimOpen) setLimitOpen(true)
  }, [refTooLong, limitMessage, measuredSec, modelId, videoAsset?.id, trimOpen])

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
      setBackgroundAssets((prev) =>
        refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev),
      )
      return
    }
    if (page === 'model') {
      const one = refs[0]
      if (one) setFaceAssets([one])
      return
    }
    if (page === 'garment') {
      const one = refs[0]
      if (one) setApparelAssets([one])
      return
    }
    if (forSlot === 'video') {
      setVideoAsset(refs[0] ?? null)
      return
    }
    const merge = (prev: MediaRef[]) =>
      refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev)
    if (forSlot === 'ref') {
      setRefAssets((prev) => merge(prev).slice(0, refMax))
      return
    }
    if (forSlot === 'shoe') {
      setShoeAssets(merge)
      return
    }
    if (forSlot === 'apparel' || forSlot === 'effectGarment') {
      setApparelAssets(merge)
      return
    }
    if (forSlot === 'effectModel' || forSlot === 'face') {
      const one = refs[0]
      if (one) setFaceAssets([one])
      return
    }
    if (forSlot === 'effectBackground') {
      setBackgroundAssets(merge)
    }
  }

  const onComposerPaste = createMediaPasteHandler({
    enabled: !pending && !pickerOpen,
    accept: 'any',
    onAddFiles: (files) => {
      const images = files.filter(isUploadImage)
      const videos = files.filter((f) => f.type.startsWith('video/'))
      const slot: MediaPickerSlot = isCreative
        ? 'ref'
        : videos.length > 0 && images.length === 0
          ? 'video'
          : 'shoe'
      const batch = slot === 'video' ? videos : images
      if (batch.length === 0) {
        setError(slot === 'video' ? '剪贴板没有可用视频' : '剪贴板没有可用图片')
        return
      }
      setPickSlot(slot)
      setError(null)
      uploadSlotFiles({
        files: batch,
        slot,
        requireToken,
        maxSelect:
          slot === 'ref' ? Math.max(0, refMax - refAssets.length) : null,
        onLocalError: setError,
        onPick: (refs) => {
          applyPickedRefs(refs, undefined, slot)
          setOk(
            slot === 'video'
              ? '已粘贴导入参考视频'
              : slot === 'ref'
                ? '已粘贴导入参考图'
                : '已粘贴导入鞋子图',
          )
        },
      })
    },
  })

  const removeRefAsset = (slot: MediaPickerSlot, id?: string) => {
    if (slot === 'video') {
      setVideoAsset(null)
      return
    }
    if (slot === 'ref') {
      setRefAssets((prev) => (id ? prev.filter((a) => a.id !== id) : []))
      return
    }
    if (slot === 'shoe') {
      setShoeAssets((prev) =>
        id ? prev.filter((a) => a.id !== id) : [],
      )
      return
    }
    if (slot === 'apparel' || slot === 'garment' || slot === 'effectGarment') {
      setApparelAssets((prev) =>
        id ? prev.filter((a) => a.id !== id) : [],
      )
      return
    }
    if (slot === 'effectBackground') {
      setBackgroundAssets((prev) =>
        id ? prev.filter((a) => a.id !== id) : [],
      )
      return
    }
    setFaceAssets((prev) => (id ? prev.filter((a) => a.id !== id) : []))
  }

  const detachVideogenAsset = (fromSlotId: string, id: string) => {
    if (fromSlotId === 'shoe') {
      setShoeAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'model' || fromSlotId === 'face') {
      setFaceAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'garment' || fromSlotId === 'apparel') {
      setApparelAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'background') {
      setBackgroundAssets((prev) => prev.filter((a) => a.id !== id))
      return
    }
    if (fromSlotId === 'video') {
      setVideoAsset((prev) => (prev?.id === id ? null : prev))
    }
  }

  const focusComposer = useCallback(() => {
    // Shell scrolls inside Viewport.viewportMain — window.scrollTo is a no-op.
    requestAnimationFrame(() => {
      const el = composerFocusRef.current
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

  const applyQuick = (id: string) => {
    if (id === 'creative') {
      navigate(`/${module.id}/creative`)
      return
    }
    if (isCreative) navigate(`/${module.id}/generate`)
    setQuickId(id)
    setReplaceMode('shoe')
    setPrompt('')
  }

  const applyTemplate = (tpl: Template) => {
    const ref = templateToMediaRef(tpl)
    if (!ref) {
      setError('该模板暂无可用预览视频')
      return
    }
    if (isCreative) navigate(`/${module.id}/generate`)
    setSelectedTpl(tpl)
    const durSec = templateDurationSec(tpl)
    setVideoAsset(
      durSec != null ? { ...ref, durationMs: durSec * 1000 } : ref,
    )
    setQuickId('swap')
    setReplaceMode('shoe')
    // Bind preview video only — do not inject「做同款：标题」into userPrompt.
    setPrompt('')
    setError(null)
    focusComposer()
  }

  const onGenerate = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    if (!modelId) {
      setError('暂无可用视频模型（请检查通道密钥与模型开关）')
      return
    }

    if (isCreative) {
      const creativePrompt = prompt.trim()
      if (!creativePrompt) {
        setError('请描述你要的视频')
        return
      }
      const refImageUrls = mediaUrls(refAssets)
      if (refImageUrls.length > refMax) {
        setError(
          `参考图合计 ${refImageUrls.length} 张，超过当前视频模型上限 ${refMax} 张`,
        )
        return
      }
      if (refuseIfNoPoints()) return
      setPending(true)
      setError(null)
      setOk(null)
      const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
      submitIdempotencyKey.current = idemKey
      try {
        const token = requireToken()
        const sourceLabels = collectSourceLabels(refAssets)
        const job = await createJob(
          token,
          {
            module: 'videogen',
            feature: 'creative',
            input: {
              prompt: creativePrompt,
              modelId,
              aspect: aspect || undefined,
              resolution: resolution || undefined,
              duration:
                typeof duration === 'number' && duration > 0
                  ? duration
                  : undefined,
              generateAudio: audioCapable ? generateAudio : undefined,
              refImageUrls,
              refImageObjectKeys: mediaObjectKeys(refAssets),
              ...(sourceLabels ? { sourceLabels } : {}),
            },
          },
          idemKey,
        )
        submitIdempotencyKey.current = null
        jobsQueue?.notifyJobCreated(submitOriginFromEvent(e))
        setOk(
          `任务 ${job.id} 已排队 · 预期 ${job.expectedOutputCount} 个产出 · 预估 ${job.costPoints} 积分`,
        )
        void refreshMe()
      } catch (err) {
        setError(onError(err))
      } finally {
        setPending(false)
      }
      return
    }

    const shoeImageUrls = mediaUrls(shoeAssets)
    const apparelImageUrls = mediaUrls(apparelAssets)
    const faceImageUrls = mediaUrls(faceAssets)
    const backgroundImageUrls = mediaUrls(backgroundAssets)
    const videoUrl = videoAsset?.url?.trim() ?? ''
    if (refTooLong && limitMessage) {
      setError(limitMessage)
      setTrimOpen(false)
      setLimitOpen(true)
      return
    }
    let probedDurationMs: number | undefined
    if (trimBounds && videoUrl && measuredSec == null) {
      setPending(true)
      const probedMs = await probeVideoDurationMs(videoUrl)
      if (probedMs == null) {
        setPending(false)
        setError('无法确认参考视频时长，请稍后重试')
        return
      }
      probedDurationMs = probedMs
      setVideoAsset((prev) =>
        prev && prev.id === videoAsset?.id
          ? { ...prev, durationMs: probedMs }
          : prev,
      )
      const sec = Math.max(1, Math.round(probedMs / 1000))
      if (sec > trimBounds.maxSec) {
        setPending(false)
        setError(
          referenceTooLongMessage({
            modelLabel: selectedModel?.label ?? '当前模型',
            sec,
            limit: trimBounds.maxSec,
            offerSeedance:
              wan30 &&
              seedanceModel != null &&
              sec <= SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC,
          }),
        )
        setTrimOpen(false)
        setLimitOpen(true)
        return
      }
      setPending(false)
    }
    if (!videoUrl) {
      setError('请上传参考视频')
      return
    }
    const smart = replaceMode === 'smart'
    if (!smart && shoeImageUrls.length < 1) {
      setError('请至少上传一张鞋子图')
      return
    }
    if (
      smart &&
      shoeImageUrls.length +
        apparelImageUrls.length +
        faceImageUrls.length +
        backgroundImageUrls.length <
        1
    ) {
      setError('请至少上传鞋子、模特、服装、场景中的一类')
      return
    }
    if (
      smart &&
      seedance25 &&
      faceAssets.some(
        (a) => a.source !== 'library-model' || !a.libraryModelId?.trim(),
      )
    ) {
      setError('Seedance 换模特必须从模特库选择')
      return
    }
    const faceLibrarySlots = faceAssets
      .filter((a) => a.source === 'library-model' && a.libraryModelId)
      .map((a) => ({
        modelId: a.libraryModelId!,
        slotId: a.id,
      }))
    const shoeAssetIds = catalogAssetIds(shoeAssets)
    const apparelAssetIds = catalogAssetIds(apparelAssets)
    const faceAssetIds = catalogAssetIds(faceAssets)
    const backgroundAssetIds = catalogAssetIds(backgroundAssets)
    const videoAssetId =
      videoAsset &&
      (videoAsset.source === 'upload' || videoAsset.source === 'asset')
        ? videoAsset.id
        : undefined
    const referenceDurationMs =
      probedDurationMs ??
      (typeof videoAsset?.durationMs === 'number' &&
      Number.isFinite(videoAsset.durationMs) &&
      videoAsset.durationMs > 0
        ? videoAsset.durationMs
        : undefined)
    if (refuseIfNoPoints()) return
    setPending(true)
    setError(null)
    setOk(null)
    const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
    submitIdempotencyKey.current = idemKey
    try {
      const token = requireToken()
      const userPrompt = prompt.trim() || undefined
      const sourceLabels = collectSourceLabels([
        ...shoeAssets,
        ...faceAssets,
        ...apparelAssets,
        ...backgroundAssets,
      ])
      const job = await createJob(
        token,
        {
          module: 'videogen',
          feature: 'generate',
          input: {
            mode: smart ? 'smart' : 'shoe',
            modelId,
            shoeImageUrls,
            shoeImageObjectKeys: mediaObjectKeys(shoeAssets),
            apparelImageUrls:
              smart && apparelImageUrls.length > 0
                ? apparelImageUrls
                : undefined,
            apparelImageObjectKeys:
              smart && apparelImageUrls.length > 0
                ? mediaObjectKeys(apparelAssets)
                : undefined,
            faceImageUrls:
              smart && faceImageUrls.length > 0 ? faceImageUrls : undefined,
            faceImageObjectKeys:
              smart && faceImageUrls.length > 0
                ? mediaObjectKeys(faceAssets)
                : undefined,
            backgroundImageUrls:
              smart && backgroundImageUrls.length > 0
                ? backgroundImageUrls
                : undefined,
            backgroundImageObjectKeys:
              smart && backgroundImageUrls.length > 0
                ? mediaObjectKeys(backgroundAssets)
                : undefined,
            faceLibrarySlots:
              smart && faceLibrarySlots.length > 0
                ? faceLibrarySlots
                : undefined,
            videoUrl,
            ...(videoAsset?.objectKey?.trim()
              ? { videoObjectKey: videoAsset.objectKey.trim() }
              : {}),
            userPrompt,
            aspect: 'adaptive',
            resolution: resolution || undefined,
            referenceDurationMs,
            generateAudio: audioCapable ? generateAudio : undefined,
            shoeAssetIds:
              shoeAssetIds.length > 0 ? shoeAssetIds : undefined,
            apparelAssetIds:
              apparelAssetIds.length > 0 ? apparelAssetIds : undefined,
            faceAssetIds:
              faceAssetIds.length > 0 ? faceAssetIds : undefined,
            backgroundAssetIds:
              backgroundAssetIds.length > 0 ? backgroundAssetIds : undefined,
            videoAssetId,
            ...(sourceLabels ? { sourceLabels } : {}),
            templateId: selectedTpl?.id ?? null,
            quickAction: quickId,
          },
        },
        idemKey,
      )
      submitIdempotencyKey.current = null
      jobsQueue?.notifyJobCreated(submitOriginFromEvent(e))
      setOk(
        `任务 ${job.id} 已排队 · 预期 ${job.expectedOutputCount} 个产出 · 预估 ${job.costPoints} 积分`,
      )
      void refreshMe()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const selectedInPicker =
    pickSlot === 'video'
      ? videoAsset
        ? new Set([videoAsset.id])
        : new Set<string>()
      : pickSlot === 'ref'
        ? new Set(refAssets.map((a) => a.id))
        : pickSlot === 'shoe'
          ? new Set(shoeAssets.map((a) => a.id))
          : pickSlot === 'garment' ||
              pickSlot === 'effectGarment' ||
              pickSlot === 'apparel'
            ? new Set(apparelAssets.map((a) => a.id))
            : pickSlot === 'effectBackground'
              ? new Set(backgroundAssets.map((a) => a.id))
              : new Set(faceAssets.map((a) => a.id))

  const confirmTrim = async (range: TrimRange) => {
    if (!videoAsset || !modelId) return
    const source =
      videoAsset.source === 'template'
        ? { templateId: videoAsset.id }
        : videoAsset.source === 'upload' || videoAsset.source === 'asset'
          ? { assetId: videoAsset.id }
          : null
    if (!source) {
      setTrimError('这个参考视频无法裁剪')
      return
    }
    setTrimPending(true)
    setTrimError(null)
    try {
      const authed = requireToken()
      const result = await trimMedia(
        authed,
        {
          modelId,
          startSec: range.startSec,
          endSec: range.endSec,
          ...source,
        },
        crypto.randomUUID(),
      )
      setVideoAsset(assetToMediaRef(result.asset, 'upload'))
      setTrimOpen(false)
      setLimitOpen(false)
    } catch (err) {
      setTrimError(onError(err))
    } finally {
      setTrimPending(false)
    }
  }

  const costLabel = selectedModel
    ? channelQuoteLabel(selectedModel, {
        resolution: resolution || undefined,
        durationSec: isCreative
          ? typeof duration === 'number' && duration > 0
            ? duration
            : undefined
          : measuredSec,
      })
    : '—'

  return (
    <Page data-nav-enter="fade-drift" data-nav-exit="fade-drift">
      <div className={styles.root}>
        <div ref={composerFocusRef}>
          <header className={styles.hero}>
            <h1 className={styles.heroTitle}>{hero.title}</h1>
            <p className={styles.heroSub}>{hero.sub}</p>
          </header>

          <div className={styles.composerWrap}>
            <form
              className={styles.composer}
              onPaste={onComposerPaste}
              onSubmit={(e) => void onGenerate(e)}
            >
              <IconButton
                className={styles.promptExpand}
                icon={Expand}
                aria-label="放大查看提示词"
                onClick={() => setPromptOpen(true)}
              />
              <div className={styles.composerMain}>
                {isCreative ? (
                  <div className={styles.attachStrip} aria-label="参考素材">
                    <MediaAttachSlot
                      label="参考图"
                      icon={Upload}
                      assets={refAssets}
                      onOpen={() => openPicker('ref')}
                      onRemove={(id) => removeRefAsset('ref', id)}
                      onReorder={(from, to) =>
                        setRefAssets((prev) => reorderMediaRefs(prev, from, to))
                      }
                      slotId="ref"
                      max={refMax}
                    />
                  </div>
                ) : (
                  <div className={styles.attachStrip} aria-label="参考素材">
                    <MediaAttachSlot
                      label="鞋子"
                      icon={Upload}
                      assets={shoeAssets}
                      onOpen={() => openPicker('shoe')}
                      onRemove={(id) => removeRefAsset('shoe', id)}
                      onReorder={(from, to) =>
                        setShoeAssets((prev) => reorderMediaRefs(prev, from, to))
                      }
                      slotId="shoe"
                      dragGroup={VIDEO_DRAG_GROUP}
                      onReceive={(asset, fromSlotId) => {
                        if (asset.kind === 'video') return
                        detachVideogenAsset(fromSlotId, asset.id)
                        setShoeAssets((prev) =>
                          appendUniqueMediaRef(prev, asset),
                        )
                      }}
                    />
                    {replaceMode === 'smart' ? (
                      <>
                        <MediaAttachSlot
                          label="模特"
                          icon={User}
                          assets={faceAssets}
                          onOpen={() => openPicker('effectModel')}
                          onRemove={(id) => removeRefAsset('effectModel', id)}
                          single
                          alignTop
                          slotId="model"
                          dragGroup={VIDEO_DRAG_GROUP}
                          onReceive={(asset, fromSlotId) => {
                            if (asset.kind === 'video') return
                            detachVideogenAsset(fromSlotId, asset.id)
                            setFaceAssets([asset])
                          }}
                        />
                        <MediaAttachSlot
                          label="服装"
                          icon={Layers}
                          assets={apparelAssets}
                          onOpen={() => openPicker('effectGarment')}
                          onRemove={(id) => removeRefAsset('effectGarment', id)}
                          single
                          slotId="garment"
                          dragGroup={VIDEO_DRAG_GROUP}
                          onReceive={(asset, fromSlotId) => {
                            if (asset.kind === 'video') return
                            detachVideogenAsset(fromSlotId, asset.id)
                            setApparelAssets([asset])
                          }}
                        />
                        <MediaAttachSlot
                          label="场景"
                          icon={Grid}
                          assets={backgroundAssets}
                          onOpen={() => openPicker('effectBackground')}
                          onRemove={(id) =>
                            removeRefAsset('effectBackground', id)
                          }
                          onReorder={(from, to) =>
                            setBackgroundAssets((prev) =>
                              reorderMediaRefs(prev, from, to),
                            )
                          }
                          slotId="background"
                          dragGroup={VIDEO_DRAG_GROUP}
                          onReceive={(asset, fromSlotId) => {
                            if (asset.kind === 'video') return
                            detachVideogenAsset(fromSlotId, asset.id)
                            setBackgroundAssets((prev) =>
                              appendUniqueMediaRef(prev, asset),
                            )
                          }}
                        />
                      </>
                    ) : null}
                    <MediaAttachSlot
                      label="视频"
                      icon={Video}
                      assets={videoAsset ? [videoAsset] : []}
                      onOpen={() => openPicker('video')}
                      onRemove={() => removeRefAsset('video')}
                      onDurationMs={(_id, durationMs) => {
                        setVideoAsset((prev) => {
                          if (!prev || prev.durationMs === durationMs) return prev
                          return { ...prev, durationMs }
                        })
                      }}
                      single
                      video
                      slotId="video"
                      dragGroup={VIDEO_DRAG_GROUP}
                      onReceive={(asset, fromSlotId) => {
                        if (asset.kind !== 'video') return
                        detachVideogenAsset(fromSlotId, asset.id)
                        setVideoAsset(asset)
                      }}
                    />
                  </div>
                )}

                <textarea
                  className={styles.prompt}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    isCreative
                      ? '描述你要的视频，可上传参考图，或纯文生视频…'
                      : replaceMode === 'smart'
                        ? '选填补充需求。鞋子、模特、服装、场景都可选，上传哪一类就替换哪一类。'
                        : '选填补充需求。上传鞋子图，替换参考视频里的鞋。'
                  }
                  rows={3}
                  aria-label={isCreative ? '创意描述' : '用户需求（可选）'}
                />
                <div
                  className={styles.composerFoot}
                  role="group"
                  aria-label="生成参数"
                >
                  {catalogModels.length > 0 ? (
                    <Select
                      id="videogen-model"
                      className={styles.footSelect}
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                      aria-label="视频模型"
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
                  {isCreative && aspectOptions.length > 0 ? (
                    <Select
                      id="videogen-aspect"
                      className={styles.footSelect}
                      value={aspect}
                      disabled={!modelId}
                      onChange={(e) => setAspect(e.target.value)}
                      aria-label="画幅"
                      placement="top"
                    >
                      {aspectOptions.map((a) => (
                        <option key={a} value={a}>
                          {formatAspectLabel(a)}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  {resolutionOptions.length > 0 ? (
                    <Select
                      id="videogen-resolution"
                      className={styles.footSelect}
                      value={resolution}
                      disabled={!modelId}
                      onChange={(e) => setResolution(e.target.value)}
                      aria-label="分辨率"
                      placement="top"
                    >
                      {resolutionOptions.map((r) => (
                        <option key={r} value={r}>
                          {formatResolutionLabel(r)}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  {isCreative && durationRange ? (
                    <div className={styles.durationPop} ref={durationPopRef}>
                      <button
                        type="button"
                        className={cx(
                          styles.durationTrigger,
                          durationOpen && styles.durationTriggerOn,
                        )}
                        disabled={!modelId}
                        aria-haspopup="dialog"
                        aria-expanded={durationOpen}
                        aria-label="时长"
                        onClick={() => setDurationOpen((open) => !open)}
                      >
                        <span>{formatDurationOptionLabel(creativeDurationSec)}</span>
                        <ChevronDown size={14} />
                      </button>
                      {durationOpen ? (
                        <div
                          className={styles.durationPanel}
                          role="dialog"
                          aria-label="时长"
                        >
                          <div className={styles.durationTrack}>
                            <Slider
                              id="videogen-duration"
                              aria-label="时长滑轨"
                              min={durationRange.min}
                              max={durationRange.max}
                              step={durationRange.step}
                              value={creativeDurationSec}
                              disabled={!modelId}
                              valueLabel={formatDurationOptionLabel(
                                creativeDurationSec,
                              )}
                              onValueChange={(v) => {
                                durationHoldRef.current = v
                                setDuration(v)
                              }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {audioCapable ? (
                    <button
                      type="button"
                      className={cx(styles.chip, generateAudio && styles.chipOn)}
                      disabled={!modelId}
                      aria-pressed={generateAudio}
                      aria-label={generateAudio ? '开声音' : '静音'}
                      onClick={() => setGenerateAudio((v) => !v)}
                    >
                      {generateAudio ? '声音' : '静音'}
                    </button>
                  ) : null}
                  {isCreative ? null : (
                    <div className={styles.modeSwitch} role="group" aria-label="替换方式">
                      <button
                        type="button"
                        className={cx(
                          styles.chip,
                          replaceMode === 'shoe' && styles.chipOn,
                        )}
                        aria-pressed={replaceMode === 'shoe'}
                        onClick={() => setReplaceMode('shoe')}
                      >
                        换鞋
                      </button>
                      <button
                        type="button"
                        className={cx(
                          styles.chip,
                          replaceMode === 'smart' && styles.chipOn,
                        )}
                        aria-pressed={replaceMode === 'smart'}
                        onClick={() => setReplaceMode('smart')}
                      >
                        智能替换
                      </button>
                    </div>
                  )}
                  <div className={styles.footRight}>
                    <span className={styles.cost}>{costLabel}</span>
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
              </div>
            </form>
          </div>
        </div>

        {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
            shared Dialog / MediaPicker use position:fixed without their own portal. */}
        {createPortal(
          <Dialog
            open={limitOpen}
            size="sm"
            title={
              trimBounds
                ? `参考视频超过 ${trimBounds.maxSec} 秒`
                : '参考视频超过模型上限'
            }
            description={limitMessage ?? undefined}
            onClose={() => setLimitOpen(false)}
            footer={
              <>
                <Button
                  variant={offerSeedance ? 'ghost' : 'primary'}
                  onClick={() => {
                    setTrimError(null)
                    setLimitOpen(false)
                    setTrimOpen(true)
                  }}
                >
                  我去裁剪
                </Button>
                {offerSeedance && seedanceModel ? (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setModelId(seedanceModel.id)
                      setLimitOpen(false)
                    }}
                  >
                    改用 Seedance 2.5
                  </Button>
                ) : null}
              </>
            }
          />,
          document.body,
        )}

        {trimBounds && videoAsset
          ? createPortal(
              <VideoTrimDialog
                open={trimOpen}
                src={videoAsset.url}
                durationSec={rawDurationSec}
                minSec={trimBounds.minSec}
                maxSec={trimBounds.maxSec}
                modelLabel={selectedModel?.label ?? '当前模型'}
                pending={trimPending}
                error={trimError}
                onClose={() => {
                  setTrimOpen(false)
                  if (refTooLong) setLimitOpen(true)
                }}
                onConfirm={(range) => {
                  void confirmTrim(range)
                }}
              />,
              document.body,
            )
          : null}

        {createPortal(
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
                isCreative
                  ? '描述你要的视频，可上传参考图，或纯文生视频…'
                  : replaceMode === 'smart'
                    ? '选填补充需求。鞋子、模特、服装、场景都可选，上传哪一类就替换哪一类。'
                    : '选填补充需求。上传鞋子图，替换参考视频里的鞋。'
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

        <nav className={styles.workflows} aria-label="视频工作流">
          {QUICK.map((q) => {
            const Icon = q.icon
            const on = isCreative ? q.id === 'creative' : quickId === q.id
            return (
              <button
                key={q.id}
                type="button"
                className={cx(styles.wf, on && styles.wfOn)}
                onClick={() => applyQuick(q.id)}
              >
                <span className={styles.wfIcon}>
                  <Icon size={16} />
                </span>
                <span className={styles.wfMeta}>
                  <span className={styles.wfLabel}>{q.label}</span>
                  <span className={styles.wfHint}>{q.hint}</span>
                </span>
              </button>
            )
          })}
        </nav>

        <VideoTemplateWall
          selectedId={selectedTpl?.id}
          onApply={applyTemplate}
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
        />,
        document.body,
      )}
    </Page>
  )
}
