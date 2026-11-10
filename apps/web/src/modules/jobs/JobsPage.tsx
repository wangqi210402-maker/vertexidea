import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Job } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Check,
  Chip,
  Download,
  IconButton,
  Image,
  Page,
  Refresh,
  SearchField,
  Toolbar,
  ToolbarRule,
  Video,
} from '@vertexidea/ui'
import { fetchJobs } from '../../api/jobs'
import { subscribeUserEvents } from '../../api/realtime'
import { useAuth } from '../../auth/AuthContext'
import { getSessionToken } from '../../auth/session'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { useMediaDownload } from '../../shell/media-transfer'

function guessExt(url: string, isVideo?: boolean): string {
  try {
    const path = new URL(url, window.location.origin).pathname
    const m = /\.([a-zA-Z0-9]{2,5})$/.exec(path)
    if (m) return `.${m[1]!.toLowerCase()}`
  } catch {
    /* ignore */
  }
  return isVideo ? '.mp4' : '.jpg'
}
import {
  JobOutputLightbox,
  type JobOutputPreview,
} from './JobOutputLightbox'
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

function slotSelectable(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slot.output?.url)
}

/** Real image outputs only — empty slots and video thumbs stay non-previewable. */
function canPreviewSlot(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slot.output?.url) && !slot.isVideo
}

function thumbClassName(slot: ThumbSlot, selected: boolean, previewable: boolean): string {
  const parts = [styles.thumb]
  if (slot.phase === 'pending' || slot.phase === 'running') parts.push(styles.thumbPending)
  if (slot.phase === 'failed') parts.push(styles.thumbFailed)
  if (selected) parts.push(styles.thumbOn)
  if (previewable) parts.push(styles.thumbPreviewable)
  return parts.join(' ')
}

function JobThumb({
  slot,
  selected,
  onToggle,
  onDownload,
  onPreview,
}: {
  slot: ThumbSlot
  selected: boolean
  onToggle: () => void
  onDownload: () => void
  onPreview: () => void
}) {
  const fullUrl = slot.output?.url
  const thumbSrc = slot.output?.thumbUrl || fullUrl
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
          {slot.failBadge ? (
            <span className={styles.thumbFailBadge}>{slot.failBadge}</span>
          ) : null}
          {slot.failLabel && slot.failLabel !== slot.failBadge ? (
            <span className={styles.thumbFailMsg}>{slot.failLabel}</span>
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
  onToggleSlot,
  onSelectGenerated,
  onDownloadSelected,
  onPreviewSlot,
}: {
  job: Job
  index: number
  selectedKeys: Set<string>
  onToggleSlot: (key: string) => void
  onSelectGenerated: (keys: string[]) => void
  onDownloadSelected: (slots: ThumbSlot[]) => void
  onPreviewSlot: (preview: JobOutputPreview) => void
}) {
  const slots = useMemo(() => buildThumbSlots(job), [job])
  const generated = slots.filter(slotSelectable)
  const selectedInCard = generated.filter((s) => selectedKeys.has(s.key))
  const KindIcon = jobKind(job) === 'video' ? Video : Image
  const doneCount = slots.filter((s) => s.phase === 'ready').length
  const title = jobTitle(job)
  const displayProgress = jobDisplayProgress(job)
  const errorText = job.errorMessage?.trim() || null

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
            onToggle={() => onToggleSlot(slot.key)}
            onDownload={() => {
              if (slot.output?.url) {
                onDownloadSelected([slot])
              }
            }}
            onPreview={() => {
              const previewUrl = slot.output?.url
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

export default function JobsPage(_props: ModulePageProps) {
  const navigate = useNavigate()
  const { requireToken, onError, token } = useApiGuard()
  const { refreshMe } = useAuth()
  const { download } = useMediaDownload()
  const [items, setItems] = useState<Job[]>([])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<JobKindFilter>('all')
  const [status, setStatus] = useState<StatusFilterKey>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [preview, setPreview] = useState<JobOutputPreview | null>(null)

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true)
      try {
        const t = requireToken()
        const page = await fetchJobs(t, { q, pageSize: 50 })
        // Replace by server page — never merge/invent client rows.
        setItems(page.items)
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        if (!opts?.silent) setLoading(false)
      }
    },
    [requireToken, onError, q],
  )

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
      const items = slots.flatMap((slot) => {
        const url = slot.output?.url?.trim()
        if (!url || !slot.output) return []
        const meta = slot.output.meta
        const studioUrl =
          meta && typeof meta.studioUrl === 'string' ? meta.studioUrl.trim() : ''
        const angleLabel =
          meta && typeof meta.angleLabel === 'string' ? meta.angleLabel.trim() : ''
        const base = angleLabel || slot.output.id
        if (!studioUrl) {
          return [
            {
              url,
              filename: `${slot.output.id}${guessExt(url, slot.isVideo)}`,
            },
          ]
        }
        return [
          { url, filename: `${base}-800.jpg` },
          { url: studioUrl, filename: `${base}-2048.jpg` },
        ]
      })
      if (items.length === 0) return
      const session = getSessionToken() || requireToken()
      void download({
        token: session,
        items,
        forceZip: items.length > 1,
        zipFilename:
          items.length > 1 ? `任务产出-${items.length}.zip` : undefined,
        label: items.length > 1 ? `任务产出 ${items.length}` : items[0]!.filename,
      }).catch((err) => {
        setError(onError(err))
      })
    },
    [download, onError, requireToken],
  )

  const closePreview = useCallback(() => setPreview(null), [])

  return (
    <Page
      title="任务中心"
      data-nav-enter="fade"
      data-nav-exit="fade"
      actions={
        <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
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
                onToggleSlot={toggleSlot}
                onSelectGenerated={selectGenerated}
                onDownloadSelected={downloadSlots}
                onPreviewSlot={setPreview}
              />
            ))}
          </div>
        )}
      </div>

      {preview ? (
        <JobOutputLightbox preview={preview} onClose={closePreview} />
      ) : null}
    </Page>
  )
}
