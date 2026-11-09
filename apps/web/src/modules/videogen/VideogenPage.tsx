import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import type { CatalogModel, Template } from '@vertexidea/shared'
import {
  defaultVideoAspectRatio,
  defaultVideoDuration,
  defaultVideoResolution,
  parseVideoCapabilities,
  resolveVideoDuration,
  videoDurationRange,
} from '@vertexidea/shared'
import {
  Badge,
  ChevronDown,
  IconButton,
  Image,
  Layers,
  Page,
  Plus,
  Refresh,
  SearchField,
  Select,
  Slider,
  Sparkles,
  Upload,
  User,
  Video,
  X,
  Zap,
  cx,
} from '@vertexidea/ui'
import { fetchCatalogModels } from '../../api/catalog'
import { createJob } from '../../api/jobs'
import { fetchTemplates } from '../../api/resources'
import { useAuth } from '../../auth/AuthContext'
import {
  MediaWall,
  mediaWallAct,
  wallAspectRatio,
} from '../../components/MediaWall'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import {
  appendUniqueMediaRef,
  catalogAssetIds,
  mediaUrls,
  type MediaRef,
} from './media-ref'
import { RefMediaPickerDrawer, type RefPickerSlot } from './RefMediaPickerDrawer'
import styles from './videogen.module.css'

type VideoMode =
  | 'shoe'
  | 'shoe_face'
  | 'shoe_apparel'
  | 'shoe_apparel_face'

const MODE_LABEL: Record<VideoMode, string> = {
  shoe: '换鞋',
  shoe_face: '换鞋换脸',
  shoe_apparel: '换鞋换服装',
  shoe_apparel_face: '换鞋换服装换脸',
}

const MODE_OPTIONS: VideoMode[] = [
  'shoe',
  'shoe_face',
  'shoe_apparel',
  'shoe_apparel_face',
]

function modeNeedsApparel(mode: VideoMode): boolean {
  return mode === 'shoe_apparel' || mode === 'shoe_apparel_face'
}

function modeNeedsFace(mode: VideoMode): boolean {
  return mode === 'shoe_face' || mode === 'shoe_apparel_face'
}

const TABS = [
  { id: 'featured', label: '精选', tag: null },
  { id: 'live', label: '真人实景', tag: '剧情演绎' },
  { id: 'closeup', label: '产品特写', tag: '产品展示' },
  { id: 'voiceover', label: '解说配音', tag: '口播' },
  { id: 'brand', label: '品牌创意', tag: '穿搭' },
  { id: 'fav', label: '收藏', tag: null },
] as const

const CATEGORIES = [
  { id: 'all', label: '全部类目' },
  { id: 'shoe', label: '女鞋' },
  { id: 'apparel', label: '服饰' },
  { id: 'home', label: '家居' },
] as const

const QUICK = [
  {
    id: 'swap',
    label: '视频换鞋',
    hint: '参考片换鞋面',
    icon: Video,
    prompt: '将商品鞋替换到参考视频脚步位置，保持运镜与光影一致。',
    mode: 'shoe' as VideoMode,
  },
  {
    id: 'scenes',
    label: '场景同款',
    hint: '模板一键成片',
    icon: Image,
    prompt: '按所选场景模板生成同款鞋类营销短视频，节奏紧凑。',
    mode: 'shoe' as VideoMode,
  },
  {
    id: 'batch',
    label: '批量成片',
    hint: '统一画幅时长',
    icon: Plus,
    prompt: '同一分镜批量出片：统一画幅与时长，保留商品主体清晰。',
    mode: 'shoe' as VideoMode,
  },
  {
    id: 'selling',
    label: '营销视频',
    hint: '钩子到卖点',
    icon: Zap,
    prompt: '开场钩子 → 多角度特写 → 上脚对比 → 收口引导下单。',
    mode: 'shoe_apparel' as VideoMode,
  },
  {
    id: 'talking',
    label: '口播成片',
    hint: '真人出镜口播',
    icon: User,
    prompt: '真人出镜口播主卖点，景别中近，字幕跟读。',
    mode: 'shoe_face' as VideoMode,
    beta: true,
  },
] as const

const HERO = {
  title: '鞋款成片，说完分镜就能出',
  sub: '顶点创想为电商女鞋短视频而生——上传鞋子图或参考片，描述运镜、节奏与卖点即可成片。',
} as const

function formatDur(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatDurationLabel(sec: number): string {
  if (sec === -1) return '自动'
  return `${sec}秒`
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

function templateDuration(t: Template): number {
  const tag = t.tags.find((x) => x.startsWith('dur:'))
  if (tag) {
    const n = Number(tag.slice(4))
    if (Number.isFinite(n) && n > 0) return n
  }
  const hash = [...t.id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return 12 + (hash % 11)
}

function matchesCategory(
  t: Template,
  category: (typeof CATEGORIES)[number]['id'],
): boolean {
  if (category === 'all') return true
  if (category === 'shoe') {
    return /靴|鞋|履/.test(t.title) || t.tags.some((x) => /鞋|靴/.test(x))
  }
  if (category === 'apparel') {
    return t.tags.includes('穿搭') || /穿|装|衣|搭/.test(t.title)
  }
  return t.tags.includes('家居') || /家居|室内/.test(t.title)
}

type RefAttachSlotProps = {
  label: string
  icon: typeof Upload
  assets: MediaRef[]
  onOpen: () => void
  onRemove: (id: string) => void
  /** When true, only one asset — add button hidden once filled. */
  single?: boolean
  video?: boolean
}

function RefAttachSlot({
  label,
  icon: Icon,
  assets,
  onOpen,
  onRemove,
  single = false,
  video = false,
}: RefAttachSlotProps) {
  const showAdd = !single || assets.length === 0
  return (
    <div className={styles.attachGroup} data-slot={label}>
      {assets.map((asset) => (
        <button
          key={asset.id}
          type="button"
          className={cx(styles.attach, styles.attachHas)}
          onClick={onOpen}
          aria-label={`${label}已选`}
        >
          {asset.url ? (
            video ? (
              <video src={asset.url} muted playsInline preload="metadata" />
            ) : (
              <img src={asset.url} alt="" />
            )
          ) : (
            <span className={styles.attachMeta}>
              <Icon size={14} />
            </span>
          )}
          <span
            className={styles.attachClear}
            role="button"
            tabIndex={0}
            aria-label={`清除${label}`}
            onClick={(e) => {
              e.stopPropagation()
              onRemove(asset.id)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                onRemove(asset.id)
              }
            }}
          >
            <X size={12} />
          </span>
        </button>
      ))}
      {showAdd ? (
        <button
          type="button"
          className={styles.attach}
          onClick={onOpen}
          aria-label={`选择或上传${label}`}
        >
          <span className={styles.attachMeta}>
            <Icon size={14} />
            <span>{label}</span>
          </span>
        </button>
      ) : null}
    </div>
  )
}

export default function VideogenPage(_props: ModulePageProps) {
  const { requireToken, onError } = useApiGuard()
  const { refreshMe } = useAuth()

  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<VideoMode>('shoe')
  const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([])
  const [modelId, setModelId] = useState('')
  const [duration, setDuration] = useState<number | ''>('')
  /** Last numeric slider position — kept when auto (`-1`) is selected. */
  const [sliderSeconds, setSliderSeconds] = useState(5)
  const [durationOpen, setDurationOpen] = useState(false)
  const durationRef = useRef<HTMLDivElement>(null)
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [generateAudio, setGenerateAudio] = useState(false)
  const [shoeAssets, setShoeAssets] = useState<MediaRef[]>([])
  const [apparelAssets, setApparelAssets] = useState<MediaRef[]>([])
  const [faceAssets, setFaceAssets] = useState<MediaRef[]>([])
  const [videoAsset, setVideoAsset] = useState<MediaRef | null>(null)
  const [pickSlot, setPickSlot] = useState<RefPickerSlot>('shoe')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('featured')
  const [category, setCategory] =
    useState<(typeof CATEGORIES)[number]['id']>('all')
  const [tplQuery, setTplQuery] = useState('')
  const [selectedTpl, setSelectedTpl] = useState<Template | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set())
  const [quickId, setQuickId] = useState<string | null>('swap')
  const [pending, setPending] = useState(false)
  const submitIdempotencyKey = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [loadingTpl, setLoadingTpl] = useState(false)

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
  const durationRange = useMemo(
    () => videoDurationRange(videoCaps),
    [videoCaps],
  )
  const audioCapable = videoCaps.generateAudio === true
  const durationAutoCapable = videoCaps.durationAuto === true

  const loadCatalog = useCallback(async () => {
    try {
      const token = requireToken()
      const page = await fetchCatalogModels(token, 'video')
      setCatalogModels(page.items)
      setModelId((prev) => {
        if (prev && page.items.some((m) => m.id === prev)) return prev
        return page.items[0]?.id ?? ''
      })
    } catch (err) {
      setError(onError(err))
    }
  }, [requireToken, onError])

  const loadTemplates = useCallback(async () => {
    setLoadingTpl(true)
    try {
      const token = requireToken()
      const page = await fetchTemplates(token, {
        q: tplQuery || undefined,
        pageSize: 50,
      })
      setTemplates(
        page.items.filter((t) => t.kind === 'video' || t.moduleId === 'videogen'),
      )
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingTpl(false)
    }
  }, [requireToken, onError, tplQuery])

  useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    setAspect(defaultVideoAspectRatio(videoCaps))
    setResolution(defaultVideoResolution(videoCaps))
    const d = defaultVideoDuration(videoCaps)
    setDuration(d ?? '')
    if (d != null && d > 0) setSliderSeconds(d)
    else if (durationRange) setSliderSeconds(durationRange.min)
    setDurationOpen(false)
    setGenerateAudio(
      audioCapable ? videoCaps.defaultGenerateAudio !== false : false,
    )
  }, [modelId, videoCaps, audioCapable, durationRange])

  useEffect(() => {
    if (!modeNeedsApparel(mode)) setApparelAssets([])
    if (!modeNeedsFace(mode)) setFaceAssets([])
  }, [mode])

  useEffect(() => {
    if (!durationOpen) return
    const onDoc = (e: MouseEvent) => {
      if (!durationRef.current?.contains(e.target as Node)) {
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

  const filteredTemplates = useMemo(() => {
    const activeTab = TABS.find((t) => t.id === tab)
    return templates.filter((t) => {
      if (tab === 'fav') return favorites.has(t.id)
      if (activeTab?.tag && !t.tags.includes(activeTab.tag)) return false
      return matchesCategory(t, category)
    })
  }, [templates, tab, category, favorites])

  const openPicker = (slot: RefPickerSlot) => {
    setPickSlot(slot)
    setPickerOpen(true)
  }

  const applyPickedRefs = (refs: MediaRef[]) => {
    if (refs.length === 0) return
    if (pickSlot === 'video') {
      setVideoAsset(refs[0] ?? null)
      return
    }
    const merge = (prev: MediaRef[]) =>
      refs.reduce((acc, r) => appendUniqueMediaRef(acc, r), prev)
    if (pickSlot === 'shoe') setShoeAssets(merge)
    else if (pickSlot === 'apparel') setApparelAssets(merge)
    else setFaceAssets(merge)
  }

  const removeRefAsset = (slot: RefPickerSlot, id?: string) => {
    if (slot === 'video') {
      setVideoAsset(null)
      return
    }
    if (slot === 'shoe') {
      setShoeAssets((prev) =>
        id ? prev.filter((a) => a.id !== id) : [],
      )
      return
    }
    if (slot === 'apparel') {
      setApparelAssets((prev) =>
        id ? prev.filter((a) => a.id !== id) : [],
      )
      return
    }
    setFaceAssets((prev) => (id ? prev.filter((a) => a.id !== id) : []))
  }

  const applyQuick = (id: string) => {
    const q = QUICK.find((x) => x.id === id)
    if (!q) return
    setQuickId(id)
    setPrompt(q.prompt)
    setMode(q.mode)
  }

  const applyTemplate = (tpl: Template) => {
    setSelectedTpl(tpl)
    setPrompt(`做同款：${tpl.title}`)
    if (durationRange) {
      const snapped = resolveVideoDuration(videoCaps, templateDuration(tpl))
      if (snapped != null && snapped > 0) {
        setDuration(snapped)
        setSliderSeconds(snapped)
      }
    }
  }

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const onGenerate = async (e?: FormEvent) => {
    e?.preventDefault()
    if (pending) return
    if (!modelId) {
      setError('暂无可用视频模型（请检查通道密钥与模型开关）')
      return
    }
    const shoeImageUrls = mediaUrls(shoeAssets)
    const apparelImageUrls = mediaUrls(apparelAssets)
    const faceImageUrls = mediaUrls(faceAssets)
    const videoUrl = videoAsset?.url?.trim() ?? ''
    if (shoeImageUrls.length < 1) {
      setError('请至少上传一张鞋子图')
      return
    }
    if (!videoUrl) {
      setError('请上传参考视频')
      return
    }
    if (modeNeedsApparel(mode) && apparelImageUrls.length < 1) {
      setError('当前模式需要至少一张衣服图')
      return
    }
    if (modeNeedsFace(mode) && faceImageUrls.length < 1) {
      setError('当前模式需要至少一张人脸图')
      return
    }
    const shoeAssetIds = catalogAssetIds(shoeAssets)
    const apparelAssetIds = catalogAssetIds(apparelAssets)
    const faceAssetIds = catalogAssetIds(faceAssets)
    const videoAssetId =
      videoAsset &&
      (videoAsset.source === 'upload' || videoAsset.source === 'asset')
        ? videoAsset.id
        : undefined
    setPending(true)
    setError(null)
    setOk(null)
    const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
    submitIdempotencyKey.current = idemKey
    try {
      const token = requireToken()
      const userPrompt = prompt.trim() || undefined
      const job = await createJob(
        token,
        {
          module: 'videogen',
          feature: 'generate',
          input: {
            mode,
            modelId,
            shoeImageUrls,
            apparelImageUrls:
              apparelImageUrls.length > 0 ? apparelImageUrls : undefined,
            faceImageUrls:
              faceImageUrls.length > 0 ? faceImageUrls : undefined,
            videoUrl,
            userPrompt,
            aspect: aspect || undefined,
            resolution: resolution || undefined,
            duration: typeof duration === 'number' ? duration : undefined,
            generateAudio: audioCapable ? generateAudio : undefined,
            shoeAssetIds:
              shoeAssetIds.length > 0 ? shoeAssetIds : undefined,
            apparelAssetIds:
              apparelAssetIds.length > 0 ? apparelAssetIds : undefined,
            faceAssetIds:
              faceAssetIds.length > 0 ? faceAssetIds : undefined,
            videoAssetId,
            templateId: selectedTpl?.id ?? null,
            quickAction: quickId,
          },
        },
        idemKey,
      )
      submitIdempotencyKey.current = null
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

  const showApparelSlot = modeNeedsApparel(mode)
  const showFaceSlot = modeNeedsFace(mode)

  const selectedInPicker =
    pickSlot === 'video'
      ? videoAsset
        ? new Set([videoAsset.id])
        : new Set<string>()
      : pickSlot === 'shoe'
        ? new Set(shoeAssets.map((a) => a.id))
        : pickSlot === 'apparel'
          ? new Set(apparelAssets.map((a) => a.id))
          : new Set(faceAssets.map((a) => a.id))

  const costLabel = selectedModel
    ? `约 ${selectedModel.pricePoints} 积分`
    : '—'

  return (
    <Page data-nav-enter="fade-drift" data-nav-exit="fade-drift">
      <div className={styles.root}>
        <header className={styles.hero}>
          <h1 className={styles.heroTitle}>{HERO.title}</h1>
          <p className={styles.heroSub}>{HERO.sub}</p>
        </header>

        <div className={styles.composerWrap}>
          <form
            className={styles.composer}
            onSubmit={(e) => void onGenerate(e)}
          >
            <div className={styles.composerMain}>
              <div className={styles.attachStrip} aria-label="参考素材">
                <RefAttachSlot
                  label="鞋子"
                  icon={Upload}
                  assets={shoeAssets}
                  onOpen={() => openPicker('shoe')}
                  onRemove={(id) => removeRefAsset('shoe', id)}
                />
                {showApparelSlot ? (
                  <RefAttachSlot
                    label="衣服"
                    icon={Layers}
                    assets={apparelAssets}
                    onOpen={() => openPicker('apparel')}
                    onRemove={(id) => removeRefAsset('apparel', id)}
                  />
                ) : null}
                {showFaceSlot ? (
                  <RefAttachSlot
                    label="人脸"
                    icon={User}
                    assets={faceAssets}
                    onOpen={() => openPicker('face')}
                    onRemove={(id) => removeRefAsset('face', id)}
                  />
                ) : null}
                <RefAttachSlot
                  label="视频"
                  icon={Video}
                  assets={videoAsset ? [videoAsset] : []}
                  onOpen={() => openPicker('video')}
                  onRemove={() => removeRefAsset('video')}
                  single
                  video
                />
              </div>

              <textarea
                className={styles.prompt}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="可选：补充卖点、口播或风格偏好（不填则按参考视频反推）…"
                rows={3}
                aria-label="用户需求（可选）"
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
                {durationRange ? (
                  <div
                    ref={durationRef}
                    className={cx(
                      styles.footSelect,
                      styles.footDuration,
                      durationOpen && styles.footDurationOpen,
                    )}
                  >
                    <button
                      type="button"
                      id="videogen-duration"
                      disabled={!modelId}
                      aria-haspopup="dialog"
                      aria-expanded={durationOpen}
                      aria-controls={
                        durationOpen ? 'videogen-duration-panel' : undefined
                      }
                      aria-label="时长"
                      onClick={() => setDurationOpen((v) => !v)}
                    >
                      <span>
                        {duration === -1
                          ? '自动'
                          : formatDurationLabel(sliderSeconds)}
                      </span>
                      <ChevronDown
                        size={14}
                        className={styles.footDurationChevron}
                        aria-hidden
                      />
                    </button>
                    {durationOpen ? (
                      <div
                        id="videogen-duration-panel"
                        className={styles.durationPanel}
                        role="dialog"
                        aria-label="选择时长"
                      >
                        <div className={styles.durationPanelMeta}>
                          <span>{durationRange.min}秒</span>
                          <strong>
                            {duration === -1
                              ? '自动'
                              : formatDurationLabel(sliderSeconds)}
                          </strong>
                          <span>{durationRange.max}秒</span>
                        </div>
                        <Slider
                          className={styles.durationPanelSlider}
                          min={durationRange.min}
                          max={durationRange.max}
                          step={durationRange.step}
                          value={sliderSeconds}
                          disabled={duration === -1}
                          aria-label="拖动调整时长"
                          onValueChange={(v) => {
                            setSliderSeconds(v)
                            setDuration(v)
                          }}
                        />
                        {durationAutoCapable ? (
                          <button
                            type="button"
                            className={cx(
                              styles.chip,
                              duration === -1 && styles.chipOn,
                            )}
                            aria-pressed={duration === -1}
                            aria-label="自动时长"
                            onClick={() => {
                              if (duration === -1) setDuration(sliderSeconds)
                              else setDuration(-1)
                            }}
                          >
                            自动
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {aspectOptions.length > 0 ? (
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
                <Select
                  id="videogen-mode"
                  className={styles.footSelect}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as VideoMode)}
                  aria-label="换鞋模式"
                  placement="top"
                >
                  {MODE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABEL[m]}
                    </option>
                  ))}
                </Select>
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

        {error ? (
          <p className={cx(styles.flash, styles.flashErr)}>{error}</p>
        ) : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        <nav className={styles.workflows} aria-label="视频工作流">
          {QUICK.map((q) => {
            const Icon = q.icon
            const on = quickId === q.id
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
                  <span className={styles.wfLabel}>
                    {q.label}
                    {'beta' in q && q.beta ? (
                      <span className={styles.wfBeta}>内测</span>
                    ) : null}
                  </span>
                  <span className={styles.wfHint}>{q.hint}</span>
                </span>
              </button>
            )
          })}
        </nav>

        <div className={styles.galleryHead}>
          <div className={styles.galleryTabs} role="tablist" aria-label="模板库">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={cx(styles.gTab, tab === t.id && styles.gTabOn)}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className={styles.galleryTools}>
            <IconButton
              icon={Refresh}
              aria-label="刷新"
              onClick={() => void loadTemplates()}
            />
            <Badge tone="neutral">
              {loadingTpl ? '加载中…' : `${filteredTemplates.length}`}
            </Badge>
            <div className={styles.search}>
              <SearchField
                value={tplQuery}
                onChange={(e) => setTplQuery(e.target.value)}
                placeholder="搜索模板"
                aria-label="搜索模板"
                onClear={() => setTplQuery('')}
              />
            </div>
            <Select
              value={category}
              onChange={(e) =>
                setCategory(
                  e.target.value as (typeof CATEGORIES)[number]['id'],
                )
              }
              aria-label="类目"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loadingTpl ? (
          <p className={styles.empty} role="status">
            正在载入模板…
          </p>
        ) : filteredTemplates.length === 0 ? (
          <p className={styles.empty} role="status">
            {tab === 'fav'
              ? '暂无收藏'
              : tplQuery.trim()
                ? '没有匹配的模板'
                : '暂无模板'}
          </p>
        ) : (
          <MediaWall
            aria-label="视频模板"
            items={filteredTemplates.map((tpl) => ({
              id: tpl.id,
              title: tpl.title,
              thumbUrl: tpl.thumbUrl,
              previewVideoUrl: tpl.previewVideoUrl ?? null,
              mediaKind: tpl.kind === 'video' ? 'video' : 'image',
              aspectRatio: wallAspectRatio(tpl.id),
              badge: formatDur(templateDuration(tpl)),
              selected: selectedTpl?.id === tpl.id,
            }))}
            onItemClick={(item) => {
              const tpl = filteredTemplates.find((t) => t.id === item.id)
              if (tpl) applyTemplate(tpl)
            }}
            renderActions={(item) => {
              const fav = favorites.has(item.id)
              const tpl = filteredTemplates.find((t) => t.id === item.id)
              if (!tpl) return null
              return (
                <>
                  <button
                    type="button"
                    className={mediaWallAct.act}
                    onClick={() => applyTemplate(tpl)}
                  >
                    做同款
                  </button>
                  <button
                    type="button"
                    className={cx(
                      mediaWallAct.act,
                      mediaWallAct.ghost,
                      fav && mediaWallAct.on,
                    )}
                    aria-label={fav ? '取消收藏' : '收藏'}
                    onClick={() => toggleFavorite(item.id)}
                  >
                    {fav ? '已藏' : '收藏'}
                  </button>
                </>
              )
            }}
          />
        )}
      </div>

      <RefMediaPickerDrawer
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
