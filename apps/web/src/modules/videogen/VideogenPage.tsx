import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Asset, Job, Template } from '@vertexidea/shared'
import {
  ArrowRight,
  Badge,
  Button,
  ChevronDown,
  Drawer,
  Field,
  IconButton,
  Image,
  Input,
  Page,
  Plus,
  Refresh,
  SearchField,
  Select,
  Textarea,
  Upload,
  User,
  Video,
  Zap,
  cx,
} from '@vertexidea/ui'
import { createJob, fetchJobs } from '../../api/jobs'
import { fetchAssets, fetchTemplates } from '../../api/resources'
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
    icon: Video,
    prompt: '将商品鞋替换到参考视频脚步位置，保持运镜与光影一致。',
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'scenes',
    label: '场景同款',
    icon: Image,
    prompt: '按所选场景模板生成同款鞋类营销短视频，节奏紧凑。',
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'batch',
    label: '批量成片',
    icon: Plus,
    prompt: '同一分镜批量出片：统一画幅与时长，保留商品主体清晰。',
    mode: 'showcase' as VideoMode,
  },
  {
    id: 'selling',
    label: '营销视频',
    icon: Zap,
    prompt: '开场钩子 → 多角度特写 → 上脚对比 → 收口 CTA。',
    mode: 'selling' as VideoMode,
  },
  {
    id: 'talking',
    label: '口播成片',
    icon: User,
    prompt: '真人出镜口播主卖点，景别中近，字幕跟读。',
    mode: 'talking' as VideoMode,
    beta: true,
  },
] as const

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

function statusTone(status: Job['status']): 'ok' | 'danger' | 'accent' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed') return 'danger'
  if (status === 'queued' || status === 'running' || status === 'partial') {
    return 'accent'
  }
  return 'neutral'
}

export default function VideogenPage({ module, featureId }: ModulePageProps) {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const segments = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const active = segments.find((s) => s.id === featureId) ?? segments[0]
  const activeId = active?.id ?? 'generate'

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
  const [editJobId, setEditJobId] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [loadingJobs, setLoadingJobs] = useState(false)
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

  const loadResults = useCallback(async () => {
    setLoadingJobs(true)
    try {
      const token = requireToken()
      const page = await fetchJobs(token, {
        module: 'videogen',
        pageSize: 20,
      })
      setJobs(page.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoadingJobs(false)
    }
  }, [requireToken, onError])

  useEffect(() => {
    if (activeId === 'generate') void loadTemplates()
  }, [activeId, loadTemplates])

  useEffect(() => {
    if (activeId === 'result' || activeId === 'edit') void loadResults()
  }, [activeId, loadResults])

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
      setOk(`任务 ${job.id} 已排队 · ${job.costPoints} 积分`)
      setEditJobId(job.id)
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const onEdit = async (e: FormEvent) => {
    e.preventDefault()
    setPending(true)
    setError(null)
    setOk(null)
    try {
      const token = requireToken()
      const job = await createJob(
        token,
        {
          module: 'videogen',
          feature: 'edit',
          input: { sourceJobId: editJobId, notes: editNotes },
        },
        crypto.randomUUID(),
      )
      setOk(`剪辑任务 ${job.id} 已提交 · ${job.costPoints} 积分`)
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
    <Page
      title={module.title}
      description="把商品图变成营销视频"
      actions={<Badge tone="ok">live</Badge>}
    >
      <div className={styles.root}>
        <div className={styles.segRow}>
          <div className={styles.seg} role="tablist" aria-label="视频阶段">
            {segments.map((seg) => (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={seg.id === active?.id}
                className={cx(styles.segBtn, seg.id === active?.id && styles.segOn)}
                onClick={() => navigate(`/${module.id}/${seg.route}`)}
              >
                {seg.title}
              </button>
            ))}
          </div>
        </div>

        {error ? <p className={cx(styles.flash, styles.flashErr)}>{error}</p> : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        {activeId === 'generate' ? (
          <>
            <form
              className={styles.composer}
              onSubmit={(e) => void onGenerate(e)}
            >
              <button
                type="button"
                className={cx(styles.drop, pickedImage && styles.dropOn)}
                onClick={() => openPicker('image')}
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
                  placeholder="请用素材描述想法，即刻成片"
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
                  <button
                    type="submit"
                    className={styles.go}
                    disabled={pending}
                  >
                    <span className={styles.goCost}>{MODEL_COST[model]}</span>
                    <ArrowRight size={15} />
                    <span>{pending ? '提交中' : '生成'}</span>
                  </button>
                </div>
              </div>
            </form>

            <div className={styles.quick}>
              {QUICK.map((q) => {
                const Icon = q.icon
                return (
                  <button
                    key={q.id}
                    type="button"
                    className={cx(
                      styles.quickBtn,
                      quickId === q.id && styles.quickOn,
                    )}
                    onClick={() => applyQuick(q.id)}
                  >
                    <span className={styles.quickIcon}>
                      <Icon size={16} />
                    </span>
                    {q.label}
                    {'beta' in q && q.beta ? (
                      <span className={styles.beta}>内测</span>
                    ) : null}
                  </button>
                )
              })}
            </div>

            <div className={styles.galleryHead}>
              <div className={styles.galleryTabs}>
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={cx(styles.gTab, tab === t.id && styles.gTabOn)}
                    onClick={() => setTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className={styles.galleryTools}>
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
                <div className={styles.search}>
                  <SearchField
                    value={tplQuery}
                    onChange={(e) => setTplQuery(e.target.value)}
                    placeholder="搜索模板"
                    aria-label="搜索模板"
                    onClear={() => setTplQuery('')}
                  />
                </div>
              </div>
            </div>

            {loadingTpl ? (
              <p className={styles.empty}>加载模板…</p>
            ) : filteredTemplates.length === 0 ? (
              <p className={styles.empty}>
                {tab === 'fav' ? '暂无收藏' : '暂无匹配模板'}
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
          </>
        ) : null}

        {activeId === 'edit' ? (
          <div className={styles.panel}>
            <h2 className={styles.panelTitle}>剪辑任务</h2>
            <form className={styles.formGrid} onSubmit={(e) => void onEdit(e)}>
              <Field label="源任务 ID" htmlFor="vg-src">
                <Input
                  id="vg-src"
                  required
                  value={editJobId}
                  onChange={(e) => setEditJobId(e.target.value)}
                  placeholder="job_…"
                  list="vg-job-options"
                />
                <datalist id="vg-job-options">
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id} />
                  ))}
                </datalist>
              </Field>
              {jobs.length > 0 ? (
                <div className={styles.jobPick}>
                  {jobs.slice(0, 6).map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      className={cx(
                        styles.jobPickBtn,
                        editJobId === j.id && styles.jobPickOn,
                      )}
                      onClick={() => setEditJobId(j.id)}
                    >
                      <span>
                        <strong>{j.feature}</strong>
                        <span
                          style={{
                            display: 'block',
                            color: 'var(--vi-fg-mute)',
                            fontSize: 12,
                          }}
                        >
                          {j.id} · {j.status}
                        </span>
                      </span>
                      <Badge tone={statusTone(j.status)}>{j.status}</Badge>
                    </button>
                  ))}
                </div>
              ) : null}
              <Field label="剪辑说明" htmlFor="vg-notes">
                <Textarea
                  id="vg-notes"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="裁剪片头、叠加字幕、加速中间段…"
                />
              </Field>
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? '提交中…' : '提交剪辑'}
              </Button>
            </form>
          </div>
        ) : null}

        {activeId === 'result' ? (
          <div className={styles.results}>
            <div className={styles.resultBar}>
              <IconButton
                icon={Refresh}
                aria-label="刷新结果"
                onClick={() => void loadResults()}
                disabled={loadingJobs}
              />
              <Badge tone="neutral">
                {loadingJobs ? '刷新中…' : `${jobs.length} 项`}
              </Badge>
            </div>
            {jobs.length === 0 ? (
              <p className={styles.empty}>暂无视频任务</p>
            ) : (
              jobs.map((j) => {
                const thumb = j.outputs[0]?.url
                return (
                  <button
                    key={j.id}
                    type="button"
                    className={styles.resultRow}
                    onClick={() => {
                      setEditJobId(j.id)
                      navigate(`/${module.id}/edit`)
                    }}
                  >
                    <div className={styles.resultThumb}>
                      {thumb ? <img src={thumb} alt="" /> : null}
                    </div>
                    <div className={styles.resultMeta}>
                      <strong>
                        {j.feature} · {j.id}
                      </strong>
                      <span>
                        {j.progress}% · {j.costPoints} 积分 · {j.updatedAt}
                      </span>
                      <div className={styles.progressTrack}>
                        <div
                          className={styles.progressFill}
                          style={{ width: `${j.progress}%` }}
                        />
                      </div>
                    </div>
                    <div className={styles.resultBadge}>
                      <Badge tone={statusTone(j.status)}>{j.status}</Badge>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        ) : null}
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
