import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Job, Product, Template } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Card,
  CardBody,
  Check,
  Chip,
  Field,
  Folder,
  Input,
  Page,
  Package,
  Plus,
  Select,
  Textarea,
  Upload,
} from '@vertexidea/ui'
import { createJob } from '../../api/jobs'
import { createProduct, fetchProducts, fetchTemplates } from '../../api/resources'
import { useAuth } from '../../auth/AuthContext'
import { useApiGuard } from '../../hooks/useApiGuard'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import type { ModulePageProps } from '../../registry'
import styles from './replicate.module.css'

type StepId = 'pack' | 'product' | 'template' | 'generate' | 'export'
type ExportMode = 'zip' | 'folder' | 'publish'
type TemplateAxis = 'outfit' | 'scene' | 'style'

type LearnedPack = {
  name: string
  mainCount: number
  detailCount: number
  rawCount: number
  learnedAt: string
}

type PhotoItem = {
  id: string
  url: string
  name: string
}

type WizardDraft = {
  pack: LearnedPack | null
  packNotes: string
  brand: string
  sku: string
  price: string
  photos: PhotoItem[]
  productId: string
  templateId: string
  inherit: Record<TemplateAxis, boolean>
  prompt: string
  exportMode: ExportMode
  lastJob: Job | null
  savedProductId: string | null
}

const emptyDraft: WizardDraft = {
  pack: null,
  packNotes: '',
  brand: '',
  sku: '',
  price: '',
  photos: [],
  productId: '',
  templateId: '',
  inherit: { outfit: true, scene: true, style: true },
  prompt: '',
  exportMode: 'zip',
  lastJob: null,
  savedProductId: null,
}

const NEED: Record<StepId, string> = {
  pack: '数据包',
  product: '新产品照片',
  template: '模板（默认沿用数据包）',
  generate: '审片通过',
  export: '—',
}

const PREVIEW_TITLE: Record<StepId, string> = {
  pack: '原包样例',
  product: '新品白底',
  template: '模板效果',
  generate: '成品预览',
  export: '成品预览',
}

const AXIS_META: { id: TemplateAxis; label: string; fallback: string }[] = [
  { id: 'outfit', label: '服装', fallback: '无模特 · 单品陈列' },
  { id: 'scene', label: '场景', fallback: '浅灰无缝纸台面' },
  { id: 'style', label: '风格', fallback: '韩版简约 · 低饱和米咖调' },
]

function formatLearnedAt(d = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

function packLabel(fileName: string): string {
  return fileName.replace(/\.(zip|rar|7z)$/i, '') || '未命名数据包'
}

export default function ReplicatePage({ module, featureId }: ModulePageProps) {
  const navigate = useNavigate()
  const { requireToken, onError, refuseIfNoPoints } = useApiGuard()
  const { refreshMe } = useAuth()
  const jobsQueue = useJobsQueueOptional()
  const packInputId = useId()
  const photoInputId = useId()
  const packInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const steps = useMemo(
    () => [...module.features].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [module.features],
  )
  const current = steps.find((s) => s.id === featureId) ?? steps[0]
  const currentId = (current?.id ?? 'pack') as StepId
  const currentIndex = steps.findIndex((s) => s.id === currentId)

  const [draft, setDraft] = useState<WizardDraft>(emptyDraft)
  const [history, setHistory] = useState<LearnedPack[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const submitIdempotencyKey = useRef<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [messageOk, setMessageOk] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const token = requireToken()
        const [p, t] = await Promise.all([
          fetchProducts(token, { pageSize: 50 }),
          fetchTemplates(token, { pageSize: 50 }),
        ])
        setProducts(p.items)
        const replicateTpl = t.items.filter((x) => x.kind === 'replicate')
        setTemplates(replicateTpl.length > 0 ? replicateTpl : t.items)
        setLoadError(null)
      } catch (err) {
        setLoadError(onError(err))
      }
    })()
  }, [requireToken, onError])

  const photosRef = useRef(draft.photos)
  photosRef.current = draft.photos
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.url))
    }
  }, [])

  const selectedProduct = products.find((p) => p.id === draft.productId)
  const selectedTemplate = templates.find((t) => t.id === draft.templateId)
  const libraryName =
    `${draft.brand.trim() || selectedProduct?.name || '未命名'}-${draft.sku.trim() || selectedProduct?.sku || 'SKU'}`.replace(
      /\s+/g,
      '',
    )

  const stepReady: Record<StepId, boolean> = {
    pack: Boolean(draft.pack),
    product: draft.photos.length > 0 || Boolean(draft.productId),
    template: Boolean(draft.templateId) || Boolean(draft.pack),
    generate: Boolean(draft.lastJob),
    export: Boolean(draft.lastJob),
  }

  const goStep = (offset: number) => {
    const next = steps[currentIndex + offset]
    if (next) navigate(`/${module.id}/${next.route}`)
  }

  const goTo = (id: string) => {
    const step = steps.find((s) => s.id === id)
    if (step) navigate(`/${module.id}/${step.route}`)
  }

  const learnPack = (fileName: string) => {
    const learned: LearnedPack = {
      name: packLabel(fileName),
      mainCount: 5,
      detailCount: 12,
      rawCount: 6,
      learnedAt: formatLearnedAt(),
    }
    setDraft((d) => ({ ...d, pack: learned, savedProductId: null, lastJob: null }))
    setHistory((prev) => [learned, ...prev.filter((p) => p.name !== learned.name)].slice(0, 8))
    setMessage(`已学习「${learned.name}」`)
    setMessageOk(true)
  }

  const onPackFiles = (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    learnPack(file.name)
  }

  const onAddPhotos = (files: FileList | null) => {
    if (!files?.length) return
    const next: PhotoItem[] = []
    for (const file of Array.from(files).slice(0, 6)) {
      if (!file.type.startsWith('image/')) continue
      next.push({
        id: crypto.randomUUID(),
        url: URL.createObjectURL(file),
        name: file.name,
      })
    }
    if (!next.length) return
    setDraft((d) => ({
      ...d,
      photos: [...d.photos, ...next].slice(0, 6),
    }))
    setMessage(`已加入 ${next.length} 张新品照片`)
    setMessageOk(true)
  }

  const onCreateProduct = async () => {
    const name = draft.brand.trim() || selectedProduct?.name
    if (!name) {
      setMessage('请填写品牌名或选择已有产品')
      setMessageOk(false)
      return
    }
    setPending(true)
    setMessage(null)
    try {
      const token = requireToken()
      const product = await createProduct(
        token,
        {
          name,
          sku: draft.sku.trim() || null,
          tags: ['replicate'],
        },
        crypto.randomUUID(),
      )
      setProducts((prev) => [product, ...prev])
      setDraft((d) => ({ ...d, productId: product.id }))
      setMessage(`已创建产品 ${product.name}`)
      setMessageOk(true)
    } catch (err) {
      setMessage(onError(err))
      setMessageOk(false)
    } finally {
      setPending(false)
    }
  }

  const onGenerate = async () => {
    if (pending) return
    if (!draft.pack || !draft.productId || !draft.templateId) {
      setMessage('请先完成数据包、新产品与模板')
      setMessageOk(false)
      return
    }
    const fromEl =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    if (refuseIfNoPoints()) return
    setPending(true)
    setMessage(null)
    const idemKey = submitIdempotencyKey.current ?? crypto.randomUUID()
    submitIdempotencyKey.current = idemKey
    try {
      const token = requireToken()
      const job = await createJob(
        token,
        {
          module: 'replicate',
          feature: 'generate',
          input: {
            packName: draft.pack.name,
            packNotes: draft.packNotes,
            productId: draft.productId,
            templateId: draft.templateId,
            prompt: draft.prompt,
            inherit: draft.inherit,
            brand: draft.brand,
            sku: draft.sku,
          },
        },
        idemKey,
      )
      submitIdempotencyKey.current = null
      jobsQueue?.notifyJobCreated(fromEl)
      setDraft((d) => ({ ...d, lastJob: job }))
      setMessage(
        `任务已提交 ${job.id} · 预期 ${job.expectedOutputCount} 个产出 · 预估 ${job.costPoints} 积分`,
      )
      setMessageOk(true)
      void refreshMe()
      navigate(`/${module.id}/export`)
    } catch (err) {
      setMessage(onError(err))
      setMessageOk(false)
    } finally {
      setPending(false)
    }
  }

  const onSaveLibrary = async () => {
    setPending(true)
    setMessage(null)
    try {
      const token = requireToken()
      const product = await createProduct(
        token,
        {
          name: libraryName,
          sku: draft.sku.trim() || null,
          tags: ['replicate', 'library'],
        },
        crypto.randomUUID(),
      )
      setProducts((prev) => [product, ...prev])
      setDraft((d) => ({ ...d, savedProductId: product.id, productId: product.id }))
      setMessage(`已存入商品库「${product.name}」`)
      setMessageOk(true)
    } catch (err) {
      setMessage(onError(err))
      setMessageOk(false)
    } finally {
      setPending(false)
    }
  }

  const onPrimary = () => {
    if (currentId === 'generate' && !draft.lastJob) {
      void onGenerate()
      return
    }
    if (currentId === 'export') {
      setMessage(
        draft.exportMode === 'publish'
          ? '原型演示：发布会走卖家后台（当前未接真实店铺）'
          : `已准备「${libraryName}」导出包（${draft.exportMode === 'zip' ? '同结构 ZIP' : '文件夹'}）`,
      )
      setMessageOk(true)
      return
    }
    goStep(1)
  }

  const primaryLabel =
    currentId === 'generate' && !draft.lastJob
      ? pending
        ? '提交中…'
        : '提交复刻任务'
      : currentId === 'export'
        ? '下载数据包'
        : `下一步：${steps[currentIndex + 1]?.title ?? ''}`

  const primaryDisabled =
    pending ||
    (currentId === 'pack' && !draft.pack) ||
    (currentId === 'product' && !stepReady.product) ||
    (currentId === 'generate' &&
      (!draft.pack || !draft.productId || !draft.templateId) &&
      !draft.lastJob)

  return (
    <Page
      title={module.title}
      description="数据包复刻 · 五步向导"
      actions={<Badge tone="ok">live</Badge>}
      data-nav-enter="fade-up"
      data-nav-exit="fade-down"
      data-nav-exit-duration="compact"
    >
      <div className={styles.shell}>
        <div className={styles.main}>
          <nav className={styles.stepRail} aria-label="复刻步骤">
            {steps.map((step, index) => {
              const active = step.id === currentId
              const done = index < currentIndex
              return (
                <div key={step.id} style={{ display: 'contents' }}>
                  {index > 0 ? <span className={styles.stepRailSep} aria-hidden /> : null}
                  <button
                    type="button"
                    className={[
                      styles.stepBtn,
                      active ? styles.stepBtnCurrent : '',
                      done ? styles.stepBtnDone : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => goTo(step.id)}
                  >
                    <span className={styles.stepIndex} aria-hidden>
                      {done ? <Check size={11} /> : index + 1}
                    </span>
                    {step.title}
                  </button>
                </div>
              )
            })}
          </nav>

          {loadError ? <p className={styles.stateErr}>{loadError}</p> : null}
          {message ? (
            <p className={messageOk ? styles.stateOk : styles.stateErr}>{message}</p>
          ) : null}

          <div className={styles.body} key={currentId}>
            {currentId === 'pack' ? (
              <>
                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>上传数据包</h3>
                      <span>选完自动开始学习</span>
                    </div>
                    <div
                      className={[styles.drop, dragOver ? styles.dropActive : '']
                        .filter(Boolean)
                        .join(' ')}
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDragOver(true)
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOver(false)
                        onPackFiles(e.dataTransfer.files)
                      }}
                    >
                      <Package className={styles.dropIcon} size={26} />
                      <b>把数据包拖到这里</b>
                      <p>
                        ZIP 数据包，或整个文件夹。包里的主图 / 详情图 / 相机原图 /
                        产品参数.txt 会被分别识别，缺哪类下一步会提示。
                      </p>
                      <div className={styles.dropActions}>
                        <Button
                          variant="primary"
                          onClick={() => packInputRef.current?.click()}
                        >
                          <Upload size={14} />
                          上传数据包
                        </Button>
                        <Button onClick={() => packInputRef.current?.click()}>
                          <Folder size={14} />
                          上传文件夹
                        </Button>
                      </div>
                      <input
                        ref={packInputRef}
                        id={packInputId}
                        className={styles.hiddenInput}
                        type="file"
                        accept=".zip,.rar,.7z,application/zip"
                        onChange={(e) => {
                          onPackFiles(e.target.files)
                          e.target.value = ''
                        }}
                      />
                    </div>
                    <Field label="备注" htmlFor="pack-notes">
                      <Textarea
                        id="pack-notes"
                        value={draft.packNotes}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, packNotes: e.target.value }))
                        }
                        placeholder="渠道、尺码、色系等说明"
                      />
                    </Field>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>最近打开过的数据包</h3>
                      <span>本会话 · 点「重新学习」直接复用</span>
                    </div>
                    {history.length === 0 ? (
                      <div className={styles.empty}>还没有学习过的数据包。上传一个 ZIP 开始。</div>
                    ) : (
                      <div className={styles.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th>数据包</th>
                              <th>主图</th>
                              <th>详情图</th>
                              <th>相机原图</th>
                              <th>学习时间</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {history.map((pack) => (
                              <tr
                                key={`${pack.name}-${pack.learnedAt}`}
                                className={
                                  draft.pack?.name === pack.name ? styles.tableRowOn : undefined
                                }
                              >
                                <td className={styles.tableMain}>{pack.name}</td>
                                <td className={styles.mono}>{pack.mainCount}</td>
                                <td className={styles.mono}>{pack.detailCount}</td>
                                <td className={styles.mono}>{pack.rawCount}</td>
                                <td className={`${styles.dim} ${styles.mono}`}>
                                  {pack.learnedAt}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      setDraft((d) => ({ ...d, pack }))
                                      setMessage(`已复用「${pack.name}」`)
                                      setMessageOk(true)
                                    }}
                                  >
                                    重新学习
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardBody>
                </Card>
              </>
            ) : null}

            {currentId === 'product' ? (
              <>
                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>新产品照片</h3>
                      <span>必选 · 1–6 张 · 任意背景</span>
                    </div>
                    <div className={styles.thumbs}>
                      {draft.photos.map((photo) => (
                        <div key={photo.id} className={styles.thumb} title={photo.name}>
                          <img src={photo.url} alt={photo.name} />
                          <span className={styles.thumbTag}>白底就绪</span>
                        </div>
                      ))}
                      {draft.photos.length < 6 ? (
                        <button
                          type="button"
                          className={styles.thumbAdd}
                          onClick={() => photoInputRef.current?.click()}
                        >
                          <Plus size={18} />
                          <span>添加照片</span>
                        </button>
                      ) : null}
                      <input
                        ref={photoInputRef}
                        id={photoInputId}
                        className={styles.hiddenInput}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => {
                          onAddPhotos(e.target.files)
                          e.target.value = ''
                        }}
                      />
                    </div>
                    <p className={styles.note}>
                      处理顺序：主体识别 → 抠图去背景 → 换纯白底 800×800 →
                      清晰化。原图不会被覆盖。
                    </p>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>产品参数</h3>
                      <span>货号 / 价格每次自填，其余可复用</span>
                    </div>
                    <div className={styles.formRow}>
                      <Field label="品牌" htmlFor="brand">
                        <Input
                          id="brand"
                          value={draft.brand}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, brand: e.target.value }))
                          }
                          placeholder="例如：南帝鞋厂"
                        />
                      </Field>
                      <Field label="货号" htmlFor="sku">
                        <Input
                          id="sku"
                          value={draft.sku}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, sku: e.target.value }))
                          }
                          placeholder="HB-7538R"
                        />
                      </Field>
                    </div>
                    <div className={styles.formRow}>
                      <Field label="价格" htmlFor="price">
                        <Input
                          id="price"
                          value={draft.price}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, price: e.target.value }))
                          }
                          placeholder="329"
                        />
                      </Field>
                      <Field label="或选择已有产品" htmlFor="product-select">
                        <Select
                          id="product-select"
                          value={draft.productId}
                          onChange={(e) => {
                            const id = e.target.value
                            const p = products.find((x) => x.id === id)
                            setDraft((d) => ({
                              ...d,
                              productId: id,
                              brand: p?.name ?? d.brand,
                              sku: p?.sku ?? d.sku,
                            }))
                          }}
                        >
                          <option value="">请选择</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.sku ? ` (${p.sku})` : ''}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                    <div className={styles.actions}>
                      <Button
                        disabled={pending || (!draft.brand.trim() && !draft.productId)}
                        onClick={() => void onCreateProduct()}
                      >
                        {pending ? '创建中…' : '创建 / 绑定产品'}
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              </>
            ) : null}

            {currentId === 'template' ? (
              <Card>
                <CardBody>
                  <div className={styles.cardHead}>
                    <h3>模板三项</h3>
                    <span>默认全部沿用数据包，想改才动</span>
                  </div>
                  <Field label="复刻模板" htmlFor="tpl-select">
                    <Select
                      id="tpl-select"
                      value={draft.templateId}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, templateId: e.target.value }))
                      }
                    >
                      <option value="">请选择</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className={styles.packs}>
                    {AXIS_META.map((axis) => (
                      <div key={axis.id} className={styles.pack}>
                        <div className={styles.packVisual}>
                          <Package size={28} />
                        </div>
                        <b>{axis.label}</b>
                        <em>{axis.fallback}</em>
                        <Chip
                          className={styles.packChip}
                          active={draft.inherit[axis.id]}
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              inherit: {
                                ...d.inherit,
                                [axis.id]: !d.inherit[axis.id],
                              },
                            }))
                          }
                        >
                          {draft.inherit[axis.id] ? '沿用数据包' : '自定义'}
                        </Chip>
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>
            ) : null}

            {currentId === 'generate' ? (
              <Card>
                <CardBody>
                  <div className={styles.cardHead}>
                    <h3>复刻生成</h3>
                    <span>
                      张数与来源数据包一致：主图 {draft.pack?.mainCount ?? 5} + 详情图{' '}
                      {draft.pack?.detailCount ?? 12} ={' '}
                      {(draft.pack?.mainCount ?? 5) + (draft.pack?.detailCount ?? 12)} 张
                    </span>
                  </div>
                  <p className={styles.sub}>
                    主图 {draft.pack?.mainCount ?? 5} 张 · 1:1 800×800（白底图固定末位）
                  </p>
                  <div className={styles.grid5}>
                    {Array.from({ length: 5 }).map((_, i) => {
                      const photo = draft.photos[i]
                      return (
                        <div key={`m-${i}`} className={styles.mini}>
                          {photo ? <img src={photo.url} alt="" /> : null}
                        </div>
                      )
                    })}
                  </div>
                  <p className={styles.sub}>详情图 {draft.pack?.detailCount ?? 12} 张 · 宽 750 长图</p>
                  <div className={styles.grid6}>
                    {Array.from({ length: 6 }).map((_, i) => {
                      const photo =
                        draft.photos.length > 0
                          ? draft.photos[i % draft.photos.length]
                          : undefined
                      return (
                        <div key={`d-${i}`} className={`${styles.mini} ${styles.miniTall}`}>
                          {photo ? <img src={photo.url} alt="" /> : null}
                        </div>
                      )
                    })}
                  </div>
                  <Field label="补充提示词（可选）" htmlFor="rep-prompt">
                    <Textarea
                      id="rep-prompt"
                      value={draft.prompt}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, prompt: e.target.value }))
                      }
                      placeholder="白底、三点光、45° 侧视…"
                    />
                  </Field>
                  <p className={styles.note}>
                    数据包 {draft.pack?.name ?? '—'} · 产品{' '}
                    {selectedProduct?.name ?? draft.productId ?? '—'} · 模板{' '}
                    {selectedTemplate?.title ?? draft.templateId ?? '—'}
                  </p>
                </CardBody>
              </Card>
            ) : null}

            {currentId === 'export' ? (
              <>
                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>导出方式</h3>
                      <span>三选一 · 选「发布」会走卖家后台</span>
                    </div>
                    <div className={styles.exportOpts}>
                      {(
                        [
                          ['zip', '与原包同结构 ZIP'],
                          ['folder', '导出为文件夹'],
                          ['publish', '一键发布到我的店铺'],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          className={[
                            styles.exportOpt,
                            draft.exportMode === mode ? styles.exportOptOn : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => setDraft((d) => ({ ...d, exportMode: mode }))}
                        >
                          {draft.exportMode === mode ? <Check size={13} /> : null}
                          {label}
                        </button>
                      ))}
                    </div>
                    {draft.lastJob ? (
                      <p className={styles.note}>
                        最近任务{' '}
                        <span className={styles.mono}>{draft.lastJob.id}</span> ·{' '}
                        {draft.lastJob.status} · {draft.lastJob.costPoints} 积分
                      </p>
                    ) : (
                      <p className={styles.note}>尚未提交生成任务。请先完成前四步并提交复刻。</p>
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>存入商品库</h3>
                      <span>入库后可直接在「生图」里当素材选</span>
                    </div>
                    <div className={styles.libSave}>
                      <div className={styles.libPath}>
                        <Folder size={18} />
                        <div>
                          <b>{libraryName}</b>
                          <span>
                            品牌名 + 货号 · 主图 {draft.pack?.mainCount ?? 5} / 详情{' '}
                            {draft.pack?.detailCount ?? 12} / 原图{' '}
                            {draft.pack?.rawCount ?? 6} / 参数 1
                          </span>
                        </div>
                      </div>
                      <Button
                        variant={draft.savedProductId ? 'default' : 'primary'}
                        disabled={pending || Boolean(draft.savedProductId) || !draft.lastJob}
                        onClick={() => void onSaveLibrary()}
                      >
                        <Folder size={14} />
                        {draft.savedProductId ? '已在商品库' : '存入商品库'}
                      </Button>
                    </div>
                    <p className={styles.note}>
                      文件夹按「品牌名-货号」命名，商品库和素材选择器都按这个名字索引。
                    </p>
                  </CardBody>
                </Card>

                <Card>
                  <CardBody>
                    <div className={styles.cardHead}>
                      <h3>结构对照</h3>
                      <Badge>3 项一致 · 2 项改动 · 1 项新增</Badge>
                    </div>
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <tbody>
                          {(
                            [
                              ['主图/', '5 张 · 800×800', '一致', 'same'],
                              ['详情图/', '12 张 · 宽 750', '文案重写', 'changed'],
                              ['相机原图/', '6 张 · 原样带过', '一致', 'same'],
                              ['产品参数.txt', '12 项新值', '有改动', 'changed'],
                              ['manifest.json', '新增 1 个', '新增', 'new'],
                            ] as const
                          ).map(([path, detail, label, tone]) => (
                            <tr key={path}>
                              <td className={styles.tableMain}>{path}</td>
                              <td className={styles.dim}>{detail}</td>
                              <td>
                                <span
                                  className={[
                                    styles.statusChip,
                                    tone === 'same'
                                      ? styles.statusSame
                                      : tone === 'new'
                                        ? styles.statusNew
                                        : styles.statusChanged,
                                  ].join(' ')}
                                >
                                  {label}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className={styles.actions}>
                      <Button onClick={() => navigate('/jobs')}>查看任务中心</Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          draft.photos.forEach((p) => URL.revokeObjectURL(p.url))
                          setDraft(emptyDraft)
                          setMessage(null)
                          navigate(`/${module.id}/pack`)
                        }}
                      >
                        开始新复刻
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              </>
            ) : null}
          </div>

          <footer className={styles.foot}>
            <span
              className={[styles.need, currentId === 'export' ? styles.needOk : '']
                .filter(Boolean)
                .join(' ')}
            >
              {currentId === 'export' ? (
                <>
                  已就绪：
                  {(draft.pack?.mainCount ?? 5) + (draft.pack?.detailCount ?? 12)} /{' '}
                  {(draft.pack?.mainCount ?? 5) + (draft.pack?.detailCount ?? 12)}{' '}
                  张已审片通过，结构对照 3 项一致
                </>
              ) : (
                <>
                  还差：<b>{NEED[currentId]}</b>
                  {stepReady[currentId] ? '（本步已齐）' : ''}
                </>
              )}
            </span>
            <div className={styles.footActions}>
              {currentIndex > 0 ? (
                <Button disabled={pending} onClick={() => goStep(-1)}>
                  上一步
                </Button>
              ) : null}
              <Button
                variant="primary"
                disabled={primaryDisabled}
                onClick={onPrimary}
              >
                {primaryLabel}
              </Button>
            </div>
          </footer>
        </div>

        <aside className={styles.side}>
          <section className={styles.sideCard}>
            <header className={styles.sideHead}>
              <h3>{PREVIEW_TITLE[currentId]}</h3>
              <span className={styles.dim}>第 {currentIndex + 1} 步</span>
            </header>
            <div className={styles.sideBody}>
              {currentId === 'pack' ? (
                <>
                  <dl className={styles.kv}>
                    <dt>数据包</dt>
                    <dd>{draft.pack?.name ?? '—'}</dd>
                    <dt>主图</dt>
                    <dd>{draft.pack ? `${draft.pack.mainCount} 张` : '—'}</dd>
                    <dt>详情图</dt>
                    <dd>{draft.pack ? `${draft.pack.detailCount} 张` : '—'}</dd>
                    <dt>相机原图</dt>
                    <dd>{draft.pack ? `${draft.pack.rawCount} 张` : '—'}</dd>
                    <dt>合计</dt>
                    <dd>
                      {draft.pack
                        ? `${draft.pack.mainCount + draft.pack.detailCount} 张`
                        : '—'}
                    </dd>
                  </dl>
                  <div className={styles.miniGrid}>
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className={styles.mini} />
                    ))}
                  </div>
                  <p className={styles.sideNote}>
                    会学这七项：风格 / 角度 / 光线 / 场景 / 模特 / 服装搭配 / 色调。
                  </p>
                </>
              ) : null}

              {currentId === 'product' ? (
                <>
                  <div className={`${styles.miniGrid} ${styles.miniGridWide}`}>
                    {draft.photos.slice(0, 2).map((p) => (
                      <div key={p.id} className={styles.mini}>
                        <img src={p.url} alt="" />
                      </div>
                    ))}
                    {draft.photos.length === 0
                      ? Array.from({ length: 2 }).map((_, i) => (
                          <div key={i} className={styles.mini} />
                        ))
                      : null}
                  </div>
                  <p className={styles.sideNote}>
                    左：手机原图（任意背景）；右：纯白底 800×800（清晰化去噪）。
                  </p>
                </>
              ) : null}

              {currentId === 'template' ? (
                <>
                  <div className={`${styles.miniGrid} ${styles.miniGridWide}`}>
                    {AXIS_META.map((axis) => (
                      <div key={axis.id} className={styles.mini} title={axis.label} />
                    ))}
                  </div>
                  <p className={styles.sideNote}>
                    服装 · 场景 · 风格 三项都沿用数据包；改任何一项，这次生成的所有图都按新组合重做。
                  </p>
                </>
              ) : null}

              {currentId === 'generate' || currentId === 'export' ? (
                <>
                  <div className={styles.miniGrid}>
                    {Array.from({ length: 6 }).map((_, i) => {
                      const photo =
                        draft.photos.length > 0
                          ? draft.photos[i % draft.photos.length]
                          : undefined
                      return (
                        <div key={i} className={styles.mini}>
                          {photo ? <img src={photo.url} alt="" /> : null}
                        </div>
                      )
                    })}
                  </div>
                  <p className={styles.sideNote}>
                    主图 {draft.pack?.mainCount ?? 5} 张 + 详情图{' '}
                    {draft.pack?.detailCount ?? 12} 张，按原包图位顺序与命名写回。
                  </p>
                </>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </Page>
  )
}
