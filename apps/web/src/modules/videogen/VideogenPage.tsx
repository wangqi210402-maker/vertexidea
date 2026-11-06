import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { Asset, Template } from '@vertexidea/shared'
import {
  Badge,
  Button,
  ChevronDown,
  Drawer,
  IconButton,
  Image,
  Page,
  Plus,
  Refresh,
  SearchField,
  Select,
  Sparkles,
  Upload,
  User,
  Video,
  Zap,
  cx,
} from '@vertexidea/ui'
import { createJob } from '../../api/jobs'
import { fetchAssets, fetchTemplates } from '../../api/resources'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import styles from './videogen.module.css'

type VideoMode = 'showcase' | 'selling' | 'talking'
type ModelTier = 'economy' | 'standard' | 'premium'

const MODE_LABEL: Record<VideoMode, string> = {
  showcase: '展示视频',
  selling: '解说视频',
  talking: '口播视频',
}

const MODE_CYCLE: VideoMode[] = ['showcase', 'selling', 'talking']

const MODEL_LABEL: Record<ModelTier, string> = {
  economy: '经济',
  standard: '标准',
  premium: '高清',
}

const MODEL_CYCLE: ModelTier[] = ['economy', 'standard', 'premium']

const MODEL_COST: Record<ModelTier, number> = {
  economy: 80,
  standard: 120,
  premium: 180,
}

const ASPECTS = ['9:16', '3:4', '1:1', '16:9'] as const
const DURATIONS = [4, 6, 8, 12] as const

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
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'scenes',
    label: '场景同款',
    hint: '模板一键成片',
    icon: Image,
    prompt: '按所选场景模板生成同款鞋类营销短视频，节奏紧凑。',
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'batch',
    label: '批量成片',
    hint: '统一画幅时长',
    icon: Plus,
    prompt: '同一分镜批量出片：统一画幅与时长，保留商品主体清晰。',
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'selling',
    label: '营销视频',
    hint: '钩子到 CTA',
    icon: Zap,
    prompt: '开场钩子 → 多角度特写 → 上脚对比 → 收口 CTA。',
    mode: 'selling' as VideoMode,
  },
  {
    id: 'talking',
    label: '口播成片',
    hint: '真人出镜口播',
    icon: User,
    prompt: '真人出镜口播主卖点，景别中近，字幕跟读。',
    mode: 'talking' as VideoMode,
    beta: true,
  },
] as const

const HERO = {
  title: '鞋款成片，说完分镜就能出',
  sub: '顶点创想为电商女鞋短视频而生——上传鞋子图或参考片，描述运镜、节奏与卖点即可成片。',
} as const

const SPAN_RATIOS = ['3 / 4', '9 / 16', '4 / 5', '1 / 1', '3 / 5'] as const

function formatDur(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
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

function cardRatio(t: Template): string {
  const hash = [...t.id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return SPAN_RATIOS[hash % SPAN_RATIOS.length]!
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

export default function VideogenPage(_props: ModulePageProps) {
  const { requireToken, onError } = useApiGuard()
  const { refreshMe } = useAuth()

  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<VideoMode>('showcase')
  const [model, setModel] = useState<ModelTier>('economy')
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>(6)
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]>('9:16')
  const [assets, setAssets] = useState<Asset[]>([])
  const [pickedImage, setPickedImage] = useState<Asset | null>(null)
  const [pickedVideo, setPickedVideo] = useState<Asset | null>(null)
  const [pickKind, setPickKind] = useState<'image' | 'video'>('image')
  const [assetOpen, setAssetOpen] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('featured')
  const [category, setCategory] =
    useState<(typeof CATEGORIES)[number]['id']>('all')
  const [tplQuery, setTplQuery] = useState('')
  const [selectedTpl, setSelectedTpl] = useState<Template | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set())
  const [quickId, setQuickId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [loadingTpl, setLoadingTpl] = useState(false)
  const [loadingAssets, setLoadingAssets] = useState(false)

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

  const loadAssets = useCallback(async () => {
    setLoadingAssets(true)
    try {
      const token = requireToken()
      const page = await fetchAssets(token, { pageSize: 40 })
      setAssets(page.items)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingAssets(false)
    }
  }, [requireToken, onError])

  useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  const filteredTemplates = useMemo(() => {
    const activeTab = TABS.find((t) => t.id === tab)
    return templates.filter((t) => {
      if (tab === 'fav') return favorites.has(t.id)
      if (activeTab?.tag && !t.tags.includes(activeTab.tag)) return false
      return matchesCategory(t, category)
    })
  }, [templates, tab, category, favorites])

  const openPicker = (kind: 'image' | 'video') => {
    setPickKind(kind)
    setAssetOpen(true)
    void loadAssets()
  }

  const chooseAsset = (asset: Asset) => {
    if (pickKind === 'video') setPickedVideo(asset)
    else setPickedImage(asset)
    setAssetOpen(false)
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
    const dur = templateDuration(tpl)
    const nearest = DURATIONS.reduce((best, cur) =>
      Math.abs(cur - dur) < Math.abs(best - dur) ? cur : best,
    )
    setDuration(nearest)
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
    if (!prompt.trim()) {
      setError('请输入创意说明')
      return
    }
    if (!pickedImage && !pickedVideo) {
      setError('请先添加鞋子图或参考视频')
      openPicker('image')
      return
    }
    setPending(true)
    setError(null)
    setOk(null)
    try {
      const token = requireToken()
      const job = await createJob(
        token,
        {
          module: 'videogen',
          feature: 'generate',
          input: {
            prompt: prompt.trim(),
            durationSec: duration,
            aspect,
            mode,
            model,
            imageAssetId: pickedImage?.id ?? null,
            videoAssetId: pickedVideo?.id ?? null,
            templateId: selectedTpl?.id ?? null,
            quickAction: quickId,
          },
        },
        crypto.randomUUID(),
      )
      setOk(`任务 ${job.id} 已排队 · 预估 ${job.costPoints} 积分`)
      void refreshMe()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const pickerAssets = assets.filter((a) =>
    pickKind === 'video' ? a.kind === 'video' : a.kind === 'image' || a.kind === 'other',
  )

  return (
    <Page>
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
            <button
              type="button"
              className={cx(styles.drop, pickedImage && styles.dropOn)}
              onClick={() => openPicker('image')}
              aria-label="上传鞋子图"
            >
              {pickedImage?.url ? (
                <img src={pickedImage.url} alt="" />
              ) : (
                <>
                  <Upload size={18} />
                  <span className={styles.dropLabel}>上传鞋子图</span>
                </>
              )}
            </button>
            <button
              type="button"
              className={cx(styles.drop, pickedVideo && styles.dropOn)}
              onClick={() => openPicker('video')}
              aria-label="添加参考视频"
            >
              {pickedVideo?.url ? (
                <img src={pickedVideo.url} alt="" />
              ) : (
                <>
                  <Video size={18} />
                  <span className={styles.dropLabel}>添加视频</span>
                </>
              )}
            </button>

            <div className={styles.composerMain}>
              <textarea
                className={styles.prompt}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述分镜、运镜与卖点，可搭配鞋子图或参考视频…"
                rows={3}
                aria-label="创意说明"
              />
              <div className={styles.toolbar}>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() =>
                    setModel(
                      MODEL_CYCLE[
                        (MODEL_CYCLE.indexOf(model) + 1) % MODEL_CYCLE.length
                      ]!,
                    )
                  }
                >
                  {MODEL_LABEL[model]}
                  <ChevronDown size={12} />
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() =>
                    setDuration(
                      DURATIONS[
                        (DURATIONS.indexOf(duration) + 1) % DURATIONS.length
                      ]!,
                    )
                  }
                >
                  {duration}s
                  <ChevronDown size={12} />
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() =>
                    setAspect(
                      ASPECTS[(ASPECTS.indexOf(aspect) + 1) % ASPECTS.length]!,
                    )
                  }
                >
                  <Image size={13} />
                  {aspect}
                  <ChevronDown size={12} />
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() =>
                    setMode(
                      MODE_CYCLE[
                        (MODE_CYCLE.indexOf(mode) + 1) % MODE_CYCLE.length
                      ]!,
                    )
                  }
                >
                  {MODE_LABEL[mode]}
                  <ChevronDown size={12} />
                </button>
                <div className={styles.footRight}>
                  <span className={styles.cost}>约 {MODEL_COST[model]} 积分</span>
                  <button
                    type="submit"
                    className={styles.go}
                    disabled={pending}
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
          <div className={styles.wall}>
            {filteredTemplates.map((tpl) => {
              const fav = favorites.has(tpl.id)
              return (
                <article
                  key={tpl.id}
                  className={cx(
                    styles.card,
                    selectedTpl?.id === tpl.id && styles.cardOn,
                  )}
                >
                  <div
                    className={styles.media}
                    style={
                      tpl.thumbUrl
                        ? undefined
                        : { aspectRatio: cardRatio(tpl) }
                    }
                  >
                    {tpl.thumbUrl ? (
                      <img src={tpl.thumbUrl} alt="" />
                    ) : (
                      <span
                        className={styles.ph}
                        style={{ aspectRatio: cardRatio(tpl) }}
                      />
                    )}
                    <span className={styles.dur}>
                      {formatDur(templateDuration(tpl))}
                    </span>
                    <div className={styles.scrim}>
                      <p className={styles.title}>{tpl.title}</p>
                    </div>
                    <div className={styles.hoverActs}>
                      <button
                        type="button"
                        className={styles.act}
                        onClick={() => applyTemplate(tpl)}
                      >
                        做同款
                      </button>
                      <button
                        type="button"
                        className={cx(
                          styles.act,
                          styles.actGhost,
                          fav && styles.actOn,
                        )}
                        aria-label={fav ? '取消收藏' : '收藏'}
                        onClick={() => toggleFavorite(tpl.id)}
                      >
                        {fav ? '已藏' : '收藏'}
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      <Drawer
        open={assetOpen}
        title={pickKind === 'video' ? '选择参考视频' : '选择鞋子图'}
        description="素材来自素材库 API"
        onClose={() => setAssetOpen(false)}
        footer={
          <Button variant="ghost" onClick={() => setAssetOpen(false)}>
            关闭
          </Button>
        }
      >
        {loadingAssets ? (
          <p className={styles.empty}>加载素材…</p>
        ) : pickerAssets.length === 0 ? (
          <p className={styles.empty}>暂无可用素材</p>
        ) : (
          <div className={styles.assetList}>
            {pickerAssets.map((a) => {
              const on =
                (pickKind === 'video' ? pickedVideo?.id : pickedImage?.id) ===
                a.id
              return (
                <button
                  key={a.id}
                  type="button"
                  className={cx(styles.assetRow, on && styles.assetRowOn)}
                  onClick={() => chooseAsset(a)}
                >
                  {a.url ? <img src={a.url} alt="" /> : <span />}
                  <div>
                    <strong>{a.name}</strong>
                    <span>
                      {a.kind} · {Math.round(a.sizeBytes / 1024)} KB
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </Drawer>
    </Page>
  )
}
