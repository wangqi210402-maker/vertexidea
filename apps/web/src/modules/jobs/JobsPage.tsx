import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  EXPORT_IMAGE_FORMATS,
  JobRole,
  displayFullUrl,
  displayThumbUrl,
  isAbnormalJobStatus,
  isExportImageFormat,
  type ExportImageFormat,
  type Job,
} from '@vertexidea/shared'
import {
  Badge,
  Button,
  Check,
  Chip,
  Dialog,
  Download,
  Field,
  IconButton,
  Image,
  Page,
  Refresh,
  SearchField,
  Select,
  Settings,
  Toolbar,
  ToolbarRule,
  Video,
} from '@vertexidea/ui'
import { createJob, fetchJobs } from '../../api/jobs'
import { updateMe } from '../../api/me'
import { subscribeUserEvents } from '../../api/realtime'
import { useAuth } from '../../auth/AuthContext'
import { getSessionToken } from '../../auth/session'
import { useApiGuard } from '../../hooks/useApiGuard'
import { exportImageExt } from '../../lib/reencode-image'
import type { ModulePageProps } from '../../registry'
import { useJobsQueue } from '../../shell/jobs-queue/JobsQueueContext'
import { useMediaDownload } from '../../shell/media-transfer'
import {
  ImageLightbox,
  type ImagePreview,
} from '../../components/ImageLightbox'
import styles from './jobs.module.css'
import {
  buildThumbSlots,
  formatUpdatedAt,
  jobDisplayProgress,
  jobKind,
  jobTitle,
  matchesKind,
  matchesStatus,
  statusLabel,
  statusTone,
  type JobKindFilter,
  type StatusFilterKey,
  type ThumbSlot,
} from './jobSlots'

const KIND_OPTIONS: { key: JobKindFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'image', label: '图片' },
  { key: 'video', label: '视频' },
]

const STATUS_OPTIONS: { key: StatusFilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'active', label: '执行中' },
  { key: 'partial', label: '部分完成' },
  /** failed + cancelled — not the misleading prototype label「执行中断」 */
  { key: 'failed', label: '异常' },
  { key: 'succeeded', label: '已完成' },
  { key: 'archived', label: '已归档' },
]

function slotFullUrl(slot: ThumbSlot): string | null {
  return displayFullUrl({
    url: slot.output?.url,
    thumbUrl: slot.output?.thumbUrl,
  })
}

function slotSelectable(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slotFullUrl(slot))
}

/** Real image outputs only — empty slots and video thumbs stay non-previewable. */
function canPreviewSlot(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slotFullUrl(slot)) && !slot.isVideo
}

function thumbClassName(slot: ThumbSlot, selected: boolean, previewable: boolean): string {
  const parts = [styles.thumb]
  if (slot.phase === 'pending' || slot.phase === 'running') parts.push(styles.thumbPending)
  if (slot.phase === 'failed') parts.push(styles.thumbFailed)
  if (selected) parts.push(styles.thumbOn)
  if (previewable) parts.push(styles.thumbPreviewable)
  return parts.join(' ')
}

function canRegenerateJob(job: Job): boolean {
  if (job.role === JobRole.Batch || job.input == null) return false
  return (
    isAbnormalJobStatus(job.status) ||
    job.status === 'succeeded' ||
    job.status === 'archived'
  )
}

function JobThumb({
  slot,
  selected,
  onToggle,
  onDownload,
  onPreview,
  onRegenerate,
  regenerating,
}: {
  slot: ThumbSlot
  selected: boolean
  onToggle: () => void
  onDownload: () => void
  onPreview: () => void
  onRegenerate?: () => void
  regenerating?: boolean
}) {
  const fullUrl = slotFullUrl(slot)
  const thumbSrc =
    displayThumbUrl({
      thumbUrl: slot.output?.thumbUrl,
      url: slot.output?.url,
    }) ?? undefined
  const previewable = canPreviewSlot(slot)
  return (
    <div
      className={thumbClassName(slot, selected, previewable)}
      title={slot.phase === 'failed' ? (slot.failLabel ?? undefined) : undefined}
    >
      {thumbSrc ? (
        previewable ? (
          <button
            type="button"
            className={styles.thumbHit}
            aria-label="放大预览"
            onClick={onPreview}
          >
            <img
              className={styles.thumbImg}
              src={thumbSrc}
              alt="任务产出"
              draggable={false}
            />
          </button>
        ) : (
          <img
            className={styles.thumbImg}
            src={thumbSrc}
            alt=""
            draggable={false}
          />
        )
      ) : (
        <div className={styles.thumbPlaceholder} aria-hidden />
      )}
      {slot.phase === 'ready' && fullUrl ? (
        <>
          <button
            type="button"
            className={styles.check}
            aria-label={selected ? '取消选择' : '选择'}
            aria-pressed={selected}
            onClick={(e) => {
              e.stopPropagation()
              onToggle()
            }}
          >
            <Check size={12} />
          </button>
          <button
            type="button"
            className={styles.dl}
            aria-label="下载"
            onClick={(e) => {
              e.stopPropagation()
              onDownload()
            }}
          >
            <Download size={12} />
          </button>
          {onRegenerate ? (
            <button
              type="button"
              className={[
                styles.thumbRegenReady,
                regenerating ? styles.thumbRegenReadyBusy : '',
              ]
                .filter(Boolean)
                .join(' ')}
              disabled={regenerating}
              aria-label="重新生成"
              onClick={(e) => {
                e.stopPropagation()
                onRegenerate()
              }}
            >
              <Refresh size={12} aria-hidden />
              {regenerating ? '提交中…' : '重新生成'}
            </button>
          ) : null}
          {slot.isVideo ? (
            <span className={styles.kindBadge} aria-hidden>
              <Video size={11} />
            </span>
          ) : null}
        </>
      ) : null}
      {slot.phase === 'running' || slot.phase === 'pending' ? (
        <>
          <div className={styles.water} style={{ height: `${slot.fillPct}%` }} />
          <span className={styles.pct}>
            {slot.hint
              ? slot.hint
              : slot.phase === 'running' && slot.fillPct > 0
                ? `${slot.fillPct}%`
                : '排队中'}
          </span>
        </>
      ) : null}
      {slot.phase === 'failed' ? (
        <div className={styles.thumbFail} role="status">
          <div className={styles.thumbFailBody}>
            {slot.failBadge ? (
              <span className={styles.thumbFailBadge}>{slot.failBadge}</span>
            ) : null}
            {slot.failLabel && slot.failLabel !== slot.failBadge ? (
              <span className={styles.thumbFailMsg}>{slot.failLabel}</span>
            ) : null}
          </div>
          {onRegenerate ? (
            <button
              type="button"
              className={styles.thumbRegen}
              disabled={regenerating}
              aria-label="重新生成"
              onClick={(e) => {
                e.stopPropagation()
                onRegenerate()
              }}
            >
              <Refresh size={12} aria-hidden />
              {regenerating ? '提交中…' : '重新生成'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function JobCard({
  job,
  index,
  selectedKeys,
  regenerating,
  onToggleSlot,
  onSelectGenerated,
  onDownloadSelected,
  onPreviewSlot,
  onRegenerate,
}: {
  job: Job
  index: number
  selectedKeys: Set<string>
  regenerating: boolean
  onToggleSlot: (key: string) => void
  onSelectGenerated: (keys: string[]) => void
  onDownloadSelected: (slots: ThumbSlot[]) => void
  onPreviewSlot: (preview: ImagePreview) => void
  onRegenerate?: () => void
}) {
  const slots = useMemo(() => buildThumbSlots(job), [job])
  const generated = slots.filter(slotSelectable)
  const selectedInCard = generated.filter((s) => selectedKeys.has(s.key))
  const KindIcon = jobKind(job) === 'video' ? Video : Image
  const doneCount = slots.filter((s) => s.phase === 'ready').length
  const title = jobTitle(job)
  const displayProgress = jobDisplayProgress(job)
  const errorText = job.errorMessage?.trim() || null
  const regen = onRegenerate && canRegenerateJob(job) ? onRegenerate : undefined

  return (
    <article
      className={styles.card}
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
    >
      <header className={styles.cardHead}>
        <div className={styles.title}>
          <KindIcon className={styles.titleIcon} size={15} />
          <span className={styles.titleText}>{title}</span>
        </div>
        <div className={styles.meta}>
          <Badge tone={statusTone(job.status)}>{statusLabel(job.status)}</Badge>
          <div className={styles.prog} aria-hidden>
            <i
              className={styles.progFill}
              style={{ width: `${displayProgress}%` }}
            />
          </div>
          <span className={styles.mono} title="已产出 / 预期产出（服务端权威）">
            {doneCount}/{slots.length}
          </span>
          <span className={styles.mono}>{formatUpdatedAt(job.updatedAt)}</span>
        </div>
      </header>

      {errorText ? (
        <p className={styles.jobError} role="status">
          {errorText}
        </p>
      ) : null}

      <div className={styles.thumbs}>
        {slots.map((slot) => (
          <JobThumb
            key={slot.key}
            slot={slot}
            selected={selectedKeys.has(slot.key)}
            regenerating={regenerating}
            onRegenerate={
              slot.phase === 'failed' || slot.phase === 'ready'
                ? regen
                : undefined
            }
            onToggle={() => onToggleSlot(slot.key)}
            onDownload={() => {
              if (slotFullUrl(slot)) {
                onDownloadSelected([slot])
              }
            }}
            onPreview={() => {
              const previewUrl = slotFullUrl(slot)
              if (!previewUrl || !canPreviewSlot(slot)) return
              onPreviewSlot({
                url: previewUrl,
                alt: `${title} 产出`,
              })
            }}
          />
        ))}
      </div>

      <footer className={styles.cardFoot}>
        <span className={styles.selCount}>
          已选 <b>{selectedInCard.length}</b> / {generated.length} 张
        </span>
        <span className={styles.spacer} />
        <Button
          type="button"
          size="sm"
          disabled={generated.length === 0}
          onClick={() => onSelectGenerated(generated.map((s) => s.key))}
        >
          全选已生成
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={selectedInCard.length === 0}
          leadingIcon={<Download size={14} />}
          onClick={() => onDownloadSelected(selectedInCard)}
        >
          下载所选
        </Button>
      </footer>
    </article>
  )
}

const FORMAT_LABEL: Record<ExportImageFormat, string> = {
  jpg: 'JPG',
  png: 'PNG',
  webp: 'WebP',
}

export default function JobsPage(_props: ModulePageProps) {
  const navigate = useNavigate()
  const { requireToken, onError, token } = useApiGuard()
  const { refreshMe, user } = useAuth()
  const jobsQueue = useJobsQueue()
  const { acknowledge, notifyJobCreated } = jobsQueue
  const { download } = useMediaDownload()
  const [items, setItems] = useState<Job[]>([])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<JobKindFilter>('all')
  const [status, setStatus] = useState<StatusFilterKey>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportSaving, setExportSaving] = useState(false)
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null)
  const exportFormatId = useId()
  const imageFormat: ExportImageFormat = isExportImageFormat(
    user?.exportImageFormat,
  )
    ? user.exportImageFormat
    : 'jpg'

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true)
      try {
        // Personal jobs — guest empty (A12); no LoginGate on passive load.
        if (!token) {
          setItems([])
          setError(null)
          return
        }
        const page = await fetchJobs(token, { q, pageSize: 50 })
        // Replace by server page — never merge/invent client rows.
        setItems(page.items)
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        if (!opts?.silent) setLoading(false)
      }
    },
    [token, onError, q],
  )

  useEffect(() => {
    acknowledge()
  }, [acknowledge])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!token) return
    const sub = subscribeUserEvents(token, {
      onEvent: (ev) => {
        if (
          ev.type === 'job.progress' ||
          ev.type === 'job.succeeded' ||
          ev.type === 'job.failed'
        ) {
          // Silent refresh avoids full-page flash / duplicate optimistic rows.
          void load({ silent: true })
          if (ev.type === 'job.succeeded' || ev.type === 'job.failed') {
            void refreshMe()
          }
        }
      },
    })
    return () => sub.close()
  }, [token, load, refreshMe])

  const kindCounts = useMemo(() => {
    const base = items.filter((j) => matchesStatus(j, status))
    return {
      all: base.length,
      image: base.filter((j) => jobKind(j) === 'image').length,
      video: base.filter((j) => jobKind(j) === 'video').length,
    }
  }, [items, status])

  const statusCounts = useMemo(() => {
    const base = items.filter((j) => matchesKind(j, kind))
    return Object.fromEntries(
      STATUS_OPTIONS.map((opt) => [
        opt.key,
        base.filter((j) => matchesStatus(j, opt.key)).length,
      ]),
    ) as Record<StatusFilterKey, number>
  }, [items, kind])

  const filtered = useMemo(
    () => items.filter((j) => matchesKind(j, kind) && matchesStatus(j, status)),
    [items, kind, status],
  )

  const toggleSlot = useCallback((key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const selectGenerated = useCallback((keys: string[]) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      const allOn = keys.every((k) => next.has(k))
      if (allOn) keys.forEach((k) => next.delete(k))
      else keys.forEach((k) => next.add(k))
      return next
    })
  }, [])

  const downloadSlots = useCallback(
    (slots: ThumbSlot[]) => {
      const imgExt = exportImageExt(imageFormat)
      const downloadItems = slots.flatMap((slot) => {
        const url = slotFullUrl(slot)
        if (!url || !slot.output) return []
        const meta = slot.output.meta
        const studioUrl =
          meta && typeof meta.studioUrl === 'string' ? meta.studioUrl.trim() : ''
        const angleLabel =
          meta && typeof meta.angleLabel === 'string' ? meta.angleLabel.trim() : ''
        const base = angleLabel || slot.output.id
        if (slot.isVideo) {
          return [{ url, filename: `${slot.output.id}.mp4` }]
        }
        if (!studioUrl) {
          return [
            {
              url,
              filename: `${slot.output.id}${imgExt}`,
              imageFormat,
            },
          ]
        }
        return [
          { url, filename: `${base}-800${imgExt}`, imageFormat },
          { url: studioUrl, filename: `${base}-2048${imgExt}`, imageFormat },
        ]
      })
      if (downloadItems.length === 0) return
      const session = getSessionToken() || requireToken()
      void download({
        token: session,
        items: downloadItems,
        forceZip: downloadItems.length > 1,
        zipFilename:
          downloadItems.length > 1
            ? `任务产出-${downloadItems.length}.zip`
            : undefined,
        label:
          downloadItems.length > 1
            ? `任务产出 ${downloadItems.length}`
            : downloadItems[0]!.filename,
      }).catch((err) => {
        setError(onError(err))
      })
    },
    [download, imageFormat, onError, requireToken],
  )

  const regenerateJob = useCallback(
    async (job: Job) => {
      if (!canRegenerateJob(job) || regeneratingId) return
      setRegeneratingId(job.id)
      setError(null)
      try {
        const auth = requireToken()
        await createJob(
          auth,
          {
            module: job.module,
            feature: job.feature,
            input: job.input,
          },
          crypto.randomUUID(),
        )
        notifyJobCreated()
        void refreshMe()
        void load({ silent: true })
      } catch (err) {
        setError(onError(err))
      } finally {
        setRegeneratingId(null)
      }
    },
    [
      load,
      notifyJobCreated,
      onError,
      refreshMe,
      regeneratingId,
      requireToken,
    ],
  )

  const saveExportFormat = useCallback(
    async (next: ExportImageFormat) => {
      if (next === imageFormat) {
        setExportOpen(false)
        return
      }
      setExportSaving(true)
      try {
        const t = requireToken()
        await updateMe(t, { exportImageFormat: next }, crypto.randomUUID())
        await refreshMe()
        setExportOpen(false)
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        setExportSaving(false)
      }
    },
    [imageFormat, onError, refreshMe, requireToken],
  )

  const closePreview = useCallback(() => setPreview(null), [])

  return (
    <Page
      title="任务中心"
      data-nav-enter="fade"
      data-nav-exit="fade"
      actions={
        <div className={styles.pageActions}>
          <IconButton
            icon={Settings}
            aria-label="导出设置"
            onClick={() => setExportOpen(true)}
          />
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            onClick={() => void load()}
          />
        </div>
      }
    >
      <div className={styles.scope}>
        <Toolbar
          variant="rail"
          start={
            <>
              <div className={styles.search}>
                <SearchField
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索任务 ID / 模块"
                  aria-label="搜索任务"
                  onClear={() => setQ('')}
                />
              </div>
              <ToolbarRule />
              <div className={styles.kindFilters} role="group" aria-label="类型筛选">
                {KIND_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.key}
                    active={kind === opt.key}
                    onClick={() => setKind(opt.key)}
                  >
                    {opt.label} {kindCounts[opt.key]}
                  </Chip>
                ))}
              </div>
            </>
          }
          end={
            <>
              <span className={styles.hint}>水位灌满 = 完成</span>
              <Button variant="primary" onClick={() => navigate('/imagegen/creative')}>
                创建新任务
              </Button>
            </>
          }
        />

        <div className={styles.strip} role="group" aria-label="状态筛选">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`${styles.stripItem} ${status === opt.key ? styles.stripItemOn : ''}`}
              onClick={() => setStatus(opt.key)}
            >
              <span className={styles.stripValue}>{statusCounts[opt.key]}</span>
              <span className={styles.stripLabel}>{opt.label}</span>
            </button>
          ))}
        </div>

        {error ? <p className={styles.errorText}>{error}</p> : null}

        {loading ? (
          <p className={styles.state}>加载任务…</p>
        ) : filtered.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>
              {items.length === 0 ? '暂无任务' : '没有符合条件的任务'}
            </p>
            <p>
              {items.length === 0
                ? '从生图、视频或复刻提交后会出现在这里。'
                : '试试切换类型或状态筛选。'}
            </p>
            {items.length === 0 ? (
              <div className={styles.emptyActions}>
                <Button variant="primary" onClick={() => navigate('/imagegen/creative')}>
                  去生图
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className={styles.list}>
            {filtered.map((job, i) => (
              <JobCard
                key={job.id}
                job={job}
                index={i}
                selectedKeys={selectedKeys}
                regenerating={regeneratingId === job.id}
                onToggleSlot={toggleSlot}
                onSelectGenerated={selectGenerated}
                onDownloadSelected={downloadSlots}
                onPreviewSlot={setPreview}
                onRegenerate={
                  canRegenerateJob(job)
                    ? () => void regenerateJob(job)
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      <ImageLightbox preview={preview} onClose={closePreview} />

      <Dialog
        open={exportOpen}
        title="导出设置"
        description="图片下载时在本地转成所选格式。视频仍为 MP4。"
        onClose={() => {
          if (!exportSaving) setExportOpen(false)
        }}
        size="sm"
        footer={
          <Button
            variant="ghost"
            disabled={exportSaving}
            onClick={() => setExportOpen(false)}
          >
            关闭
          </Button>
        }
      >
        <Field label="图片导出格式" htmlFor={exportFormatId}>
          <Select
            id={exportFormatId}
            aria-label="图片导出格式"
            value={imageFormat}
            disabled={exportSaving}
            onChange={(e) => {
              const next = e.target.value
              if (isExportImageFormat(next)) void saveExportFormat(next)
            }}
          >
            {EXPORT_IMAGE_FORMATS.map((fmt) => (
              <option key={fmt} value={fmt}>
                {FORMAT_LABEL[fmt]}
              </option>
            ))}
          </Select>
        </Field>
      </Dialog>
    </Page>
  )
}
