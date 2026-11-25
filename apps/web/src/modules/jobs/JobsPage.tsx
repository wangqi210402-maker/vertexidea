import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  EXPORT_IMAGE_FORMATS,
  JobRole,
  displayCompactThumbUrl,
  displayFullUrl,
  isAbnormalJobStatus,
  isCancellableJobStatus,
  isExportImageFormat,
  singleOutputJobInput,
  type ExportImageFormat,
  type Job,
} from '@vertexidea/shared'
import {
  Badge,
  Button,
  Check,
  Chip,
  Dialog,
  ModalConfirm,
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
import { ApiClientError } from '../../api/client'
import { cancelJob, createJob, fetchJob, fetchJobs } from '../../api/jobs'
import { updateMe } from '../../api/me'
import { subscribeUserEvents } from '../../api/realtime'
import { useAuth } from '../../auth/AuthContext'
import { getSessionToken } from '../../auth/session'
import { useApiGuard } from '../../hooks/useApiGuard'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
  type AutoRecoverController,
} from '../../lib/auto-recover-load'
import {
  ensureMediaSignPairs,
  ensureMediaSignPairsUntilThumb,
  getMediaPair,
} from '../../lib/media-sign-pair'
import { isSignedUrlFresh } from '../../lib/signed-url-cache'
import { exportImageExt } from '../../lib/reencode-image'
import type { ModulePageProps } from '../../registry'
import { useJobsQueue } from '../../shell/jobs-queue/JobsQueueContext'
import { useMediaDownload } from '../../shell/media-transfer'
import { useMediaLightbox } from '../../components/media-lightbox'
import { JobDetailDialog } from './JobDetailDialog'
import {
  buildJobDetailRows,
  collectRefObjectKeys,
  hydrateDetailRefs,
  hydrateDetailResult,
  objectKeyFromMediaUrl,
  type JobDetailRow,
} from './jobDetailRefs'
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

/** Compact grid poster — preview only; never original jpeg/mp4 as `<img>` src. */
function slotPosterUrl(slot: ThumbSlot): string | null {
  if (slot.isVideo) {
    const thumb = slot.output?.thumbUrl?.trim()
    return thumb || null
  }
  return displayCompactThumbUrl({ thumbUrl: slot.output?.thumbUrl })
}

function slotSelectable(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slotFullUrl(slot))
}

/** Ready outputs with a playable/viewable original — image or video. */
function canPreviewSlot(slot: ThumbSlot): boolean {
  return slot.phase === 'ready' && Boolean(slotFullUrl(slot))
}

function slotObjectKey(slot: ThumbSlot): string | null {
  const direct = slot.output?.objectKey?.trim()
  if (direct) return direct
  const full = slotFullUrl(slot)
  return full ? objectKeyFromMediaUrl(full) : null
}

type StillGalleryItem = { id: string; url: string; alt: string }

function stillGallery(slots: ThumbSlot[], alt: string): StillGalleryItem[] {
  const items: StillGalleryItem[] = []
  for (const slot of slots) {
    if (!canPreviewSlot(slot) || slot.isVideo) continue
    const objectKey = slotObjectKey(slot)
    const signed = objectKey ? getMediaPair(objectKey)?.url : null
    const url = signed || slotFullUrl(slot)
    if (!url) continue
    items.push({ id: slot.key, url, alt })
  }
  return items
}

function thumbClassName(slot: ThumbSlot, selected: boolean, previewable: boolean): string {
  const parts = [styles.thumb]
  if (slot.phase === 'pending' || slot.phase === 'running') parts.push(styles.thumbPending)
  if (slot.phase === 'failed') parts.push(styles.thumbFailed)
  if (selected) parts.push(styles.thumbOn)
  if (previewable) parts.push(styles.thumbPreviewable)
  return parts.join(' ')
}

function canStopJob(job: Job): boolean {
  return isCancellableJobStatus(job.status)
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
  const posterSrc = slotPosterUrl(slot) ?? undefined
  const previewable = canPreviewSlot(slot)
  return (
    <div
      className={thumbClassName(slot, selected, previewable)}
      title={slot.phase === 'failed' ? (slot.failLabel ?? undefined) : undefined}
    >
      {posterSrc ? (
        previewable ? (
          <button
            type="button"
            className={styles.thumbHit}
            aria-label={slot.isVideo ? '播放视频' : '放大预览'}
            onClick={onPreview}
          >
            <img
              className={styles.thumbImg}
              src={posterSrc}
              alt="任务产出"
              draggable={false}
            />
          </button>
        ) : (
          <img
            className={styles.thumbImg}
            src={posterSrc}
            alt=""
            draggable={false}
          />
        )
      ) : previewable && slot.isVideo ? (
        <button
          type="button"
          className={styles.thumbHit}
          aria-label="播放视频"
          onClick={onPreview}
        >
          <div className={styles.thumbPlaceholder} aria-hidden />
        </button>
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
  onOpenDetail,
  onRegenerate,
  stopping,
  onStop,
}: {
  job: Job
  index: number
  selectedKeys: Set<string>
  regenerating: boolean
  onToggleSlot: (key: string) => void
  onSelectGenerated: (keys: string[]) => void
  onDownloadSelected: (slots: ThumbSlot[]) => void
  onPreviewSlot: (slot: ThumbSlot, title: string, jobId: string) => void
  onOpenDetail: () => void
  onRegenerate?: (slot: ThumbSlot) => void
  stopping: boolean
  onStop?: () => void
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
              regen && (slot.phase === 'failed' || slot.phase === 'ready')
                ? () => regen(slot)
                : undefined
            }
            onToggle={() => onToggleSlot(slot.key)}
            onDownload={() => {
              if (slotFullUrl(slot)) {
                onDownloadSelected([slot])
              }
            }}
            onPreview={() => {
              if (!canPreviewSlot(slot)) return
              onPreviewSlot(slot, title, job.id)
            }}
          />
        ))}
      </div>

      <footer className={styles.cardFoot}>
        <span className={styles.selCount}>
          已选 <b>{selectedInCard.length}</b> / {generated.length} 张
        </span>
        <Button type="button" size="sm" onClick={onOpenDetail}>
          查看详情
        </Button>
        <span className={styles.spacer} />
        {onStop ? (
          <Button type="button" size="sm" disabled={stopping} onClick={onStop}>
            {stopping ? '终止中…' : '终止'}
          </Button>
        ) : null}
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
  const { requireToken, onError, token, refuseIfNoPoints } = useApiGuard()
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
  const mediaLb = useMediaLightbox()
  const [exportOpen, setExportOpen] = useState(false)
  const [exportSaving, setExportSaving] = useState(false)
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null)
  const [stoppingId, setStoppingId] = useState<string | null>(null)
  const [stopConfirm, setStopConfirm] = useState<Job | null>(null)
  const [detailJobId, setDetailJobId] = useState<string | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailTitle, setDetailTitle] = useState('')
  const [detailRows, setDetailRows] = useState<JobDetailRow[]>([])
  const exportFormatId = useId()
  const imageFormat: ExportImageFormat = isExportImageFormat(
    user?.exportImageFormat,
  )
    ? user.exportImageFormat
    : 'jpg'

  const recoverRef = useRef<AutoRecoverController | null>(null)
  const loadJobsRef = useRef<() => Promise<void>>(async () => {})

  const loadJobs = useCallback(async () => {
    if (!token) {
      setItems([])
      setError(null)
      return
    }
    const page = await fetchJobs(token, { q, pageSize: 50 })
    setItems(page.items)
    setError(null)
  }, [token, q])
  loadJobsRef.current = loadJobs

  const reloadJobs = useCallback(async () => {
    setLoading(true)
    try {
      await recoverRef.current?.run()
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    acknowledge()
  }, [acknowledge])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const controller = createAutoRecoverLoad({
      load: () => loadJobsRef.current(),
      onDegradedChange: (degraded) => {
        if (degraded) setError(RECOVERING_MESSAGE)
        else setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    recoverRef.current = controller
    void controller
      .run()
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiClientError && err.isUnauthorized) {
          setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
          setItems([])
          return
        }
        setError(onError(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
      controller.dispose()
      if (recoverRef.current === controller) recoverRef.current = null
    }
  }, [onError, token, q])

  useEffect(() => {
    if (!token) return
    let timer: number | null = null
    const sub = subscribeUserEvents(token, {
      onEvent: (ev) => {
        if (
          ev.type !== 'job.progress' &&
          ev.type !== 'job.succeeded' &&
          ev.type !== 'job.failed'
        ) {
          return
        }
        if (timer == null) {
          timer = window.setTimeout(() => {
            timer = null
            void recoverRef.current?.run()
          }, 600)
        }
        if (ev.type === 'job.succeeded' || ev.type === 'job.failed') {
          void refreshMe()
        }
      },
    })
    return () => {
      sub.close()
      if (timer != null) window.clearTimeout(timer)
    }
  }, [token, refreshMe])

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
    async (job: Job, slot: ThumbSlot) => {
      if (!canRegenerateJob(job) || regeneratingId) return
      if (refuseIfNoPoints()) return
      setRegeneratingId(job.id)
      setError(null)
      try {
        const auth = requireToken()
        await createJob(
          auth,
          {
            module: job.module,
            feature: job.feature,
            input: singleOutputJobInput({
              module: job.module,
              feature: job.feature,
              input: job.input,
              slot: slot.regen,
            }),
          },
          crypto.randomUUID(),
        )
        notifyJobCreated()
        void refreshMe()
        void recoverRef.current?.run()
      } catch (err) {
        setError(onError(err))
      } finally {
        setRegeneratingId(null)
      }
    },
    [
      notifyJobCreated,
      onError,
      refreshMe,
      regeneratingId,
      refuseIfNoPoints,
      requireToken,
    ],
  )

  const stopJob = useCallback(
    async (job: Job, forfeit: boolean) => {
      if (!canStopJob(job) || stoppingId) return
      setStoppingId(job.id)
      setError(null)
      try {
        const auth = requireToken()
        const result = await cancelJob(
          auth,
          job.id,
          { forfeit },
          crypto.randomUUID(),
        )
        if (result.outcome === 'confirm_required') {
          setStopConfirm(job)
          return
        }
        setStopConfirm(null)
        void refreshMe()
        void recoverRef.current?.run()
      } catch (err) {
        setStopConfirm(null)
        setError(onError(err))
      } finally {
        setStoppingId(null)
      }
    },
    [onError, refreshMe, requireToken, stoppingId],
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

  const refreshJobInList = useCallback(
    async (jobId: string): Promise<Job | null> => {
      try {
        const auth = requireToken()
        const fresh = await fetchJob(auth, jobId)
        setItems((prev) => prev.map((j) => (j.id === fresh.id ? fresh : j)))
        return fresh
      } catch (err) {
        setError(onError(err))
        return null
      }
    },
    [onError, requireToken],
  )

  const resolvePreviewSlot = useCallback(
    async (
      slot: ThumbSlot,
      jobId: string,
    ): Promise<ThumbSlot> => {
      const fullUrl = slotFullUrl(slot)
      const posterUrl = slotPosterUrl(slot)
      const needsRefresh =
        !isSignedUrlFresh(fullUrl) ||
        (slot.isVideo && posterUrl != null && !isSignedUrlFresh(posterUrl))
      if (!needsRefresh) return slot
      try {
        const fresh = await refreshJobInList(jobId)
        if (!fresh) return slot
        const next = buildThumbSlots(fresh).find((s) => s.key === slot.key)
        return next ?? slot
      } catch (err) {
        setError(onError(err))
        return slot
      }
    },
    [onError, refreshJobInList],
  )

  const openPreviewSlot = useCallback(
    async (slot: ThumbSlot, title: string, jobId: string) => {
      const auth = requireToken()
      const label = `${title} 产出`
      const objectKey = slotObjectKey(slot)

      if (slot.isVideo) {
        if (objectKey) {
          await mediaLb.openVideoByKey({
            token: auth,
            objectKey,
            title: label,
          })
          return
        }
        const ready = await resolvePreviewSlot(slot, jobId)
        const fullUrl = slotFullUrl(ready)
        if (!fullUrl) return
        mediaLb.presentVideo({
          url: fullUrl,
          title: label,
          poster: slotPosterUrl(ready),
          onMediaError: () => {
            void (async () => {
              const again = await resolvePreviewSlot(slot, jobId)
              const nextUrl = slotFullUrl(again)
              if (!nextUrl) return
              mediaLb.presentVideo({
                url: nextUrl,
                title: label,
                poster: slotPosterUrl(again),
              })
            })()
          },
        })
        return
      }

      const job = items.find((item) => item.id === jobId)
      const stills = (job ? buildThumbSlots(job) : [slot]).filter(
        (item) => canPreviewSlot(item) && !item.isVideo,
      )
      const keys = stills.flatMap((item) => {
        const key = slotObjectKey(item)
        return key ? [key] : []
      })
      if (keys.length) {
        try {
          await ensureMediaSignPairs(auth, keys)
        } catch {
          /* keep the output URLs already on the card */
        }
      }
      const gallery = stillGallery(stills, label)
      const index = gallery.findIndex((item) => item.id === slot.key)
      if (gallery.length > 0 && index >= 0) {
        mediaLb.presentStillGallery(
          gallery.map((item) => ({ url: item.url, alt: item.alt })),
          index,
        )
        return
      }

      if (objectKey) {
        await mediaLb.openStillByKey({
          token: auth,
          objectKey,
          title: label,
        })
        return
      }
      const ready = await resolvePreviewSlot(slot, jobId)
      const fullUrl = slotFullUrl(ready)
      if (!fullUrl) return
      mediaLb.presentStill({ url: fullUrl, alt: label })
    },
    [items, mediaLb, requireToken, resolvePreviewSlot],
  )

  const closeDetail = useCallback(() => {
    setDetailJobId(null)
    setDetailRows([])
    setDetailTitle('')
    setDetailLoading(false)
  }, [])

  const openDetail = useCallback(
    async (job: Job) => {
      setDetailJobId(job.id)
      setDetailTitle(jobTitle(job))
      setDetailLoading(true)
      setDetailRows([])
      try {
        const token = requireToken()
        const parent = await fetchJob(token, job.id)
        setItems((prev) =>
          prev.map((j) => (j.id === parent.id ? parent : j)),
        )
        setDetailTitle(jobTitle(parent))

        const unitMap = new Map<string, Job>()
        if (parent.role === JobRole.Batch && parent.units?.length) {
          const children = await Promise.all(
            parent.units.map((u) => fetchJob(token, u.id)),
          )
          for (const child of children) {
            unitMap.set(child.id, child)
            setItems((prev) => {
              if (prev.some((j) => j.id === child.id)) {
                return prev.map((j) => (j.id === child.id ? child : j))
              }
              return prev
            })
          }
        }
        let rows = buildJobDetailRows(parent, unitMap)
        const refKeys = collectRefObjectKeys(rows)
        if (refKeys.length > 0) {
          let pairs: Awaited<
            ReturnType<typeof ensureMediaSignPairsUntilThumb>
          > | null = null
          try {
            // A11: bounded re-sign while API async-ensures .thumb.webp
            pairs = await ensureMediaSignPairsUntilThumb(token, refKeys, {
              attempts: 4,
              delaysMs: [400, 800, 1600],
            })
          } catch {
            pairs = null
          }
          if (pairs) {
            const byKey = new Map(
              [...pairs.entries()].map(([objectKey, pair]) => [
                objectKey,
                { url: pair.url, thumbUrl: pair.thumbUrl },
              ]),
            )
            rows = rows.map((row) => ({
              ...row,
              refs: hydrateDetailRefs(row.refs, byKey, {
                clearUnhydratedThumbs: true,
                urlIsFresh: isSignedUrlFresh,
              }),
              result: hydrateDetailResult(row.result, byKey),
            }))
          } else {
            rows = rows.map((row) => ({
              ...row,
              refs: row.refs.map((ref) => {
                if (!ref.objectKey?.trim()) return ref
                // Keep url for lightbox; never paint create-time original as compact thumb.
                return { ...ref, thumbUrl: null }
              }),
              result: {
                ...row.result,
                thumbUrl:
                  row.result.kind === 'video'
                    ? row.result.thumbUrl
                    : row.result.thumbUrl?.trim() || null,
              },
            }))
          }
        } else {
          // No keys — still must not show original as compact still thumb.
          rows = rows.map((row) => ({
            ...row,
            refs: row.refs.map((ref) =>
              ref.kind === 'video' ? ref : { ...ref, thumbUrl: null },
            ),
            result: {
              ...row.result,
              thumbUrl:
                row.result.kind === 'video'
                  ? row.result.thumbUrl
                  : row.result.thumbUrl?.trim() || null,
            },
          }))
        }
        setDetailRows(rows)
        setError(null)
      } catch (err) {
        setError(onError(err))
        setDetailRows([])
      } finally {
        setDetailLoading(false)
      }
    },
    [onError, requireToken],
  )

  const previewDetailRef = useCallback(
    async (row: JobDetailRow, refIndex: number) => {
      const ref = row.refs[refIndex]
      if (!ref) return
      const auth = requireToken()
      const key =
        ref.objectKey?.trim() || objectKeyFromMediaUrl(ref.url) || null
      const title = `${detailTitle} · ${ref.label}`
      if (!key) {
        setError('无法预览：参考图缺少对象键')
        return
      }
      if (ref.kind === 'video') {
        await mediaLb.openVideoByKey({ token: auth, objectKey: key, title })
        return
      }
      await mediaLb.openStillByKey({ token: auth, objectKey: key, title })
    },
    [detailTitle, mediaLb, requireToken],
  )

  const previewDetailResult = useCallback(
    async (row: JobDetailRow) => {
      const { result } = row
      const title = `${detailTitle} · #${row.index}`
      const auth = requireToken()
      const key =
        result.objectKey?.trim() ||
        (result.fullUrl ? objectKeyFromMediaUrl(result.fullUrl) : null)

      if (result.kind === 'video') {
        if (key) {
          await mediaLb.openVideoByKey({ token: auth, objectKey: key, title })
          return
        }
        if (!result.fullUrl) return
        const fresh = await refreshJobInList(row.jobId)
        const next =
          (fresh
            ? buildJobDetailRows(fresh).find((item) => item.key === row.key)?.result
            : null) ?? result
        if (!next.fullUrl) return
        mediaLb.presentVideo({
          url: next.fullUrl,
          title,
          poster: next.thumbUrl,
          onMediaError: () => {
            void previewDetailResult(row)
          },
        })
        return
      }

      const stillRows = detailRows.filter(
        (item) => item.result.kind !== 'video' && (item.result.fullUrl || item.result.objectKey),
      )
      const keys = stillRows.flatMap((item) => {
        const objectKey =
          item.result.objectKey?.trim() ||
          (item.result.fullUrl ? objectKeyFromMediaUrl(item.result.fullUrl) : null)
        return objectKey ? [objectKey] : []
      })
      if (keys.length) {
        try {
          await ensureMediaSignPairs(auth, keys)
        } catch {
          /* keep the output URLs already on the detail row */
        }
      }
      const gallery = stillRows.flatMap((item) => {
        const objectKey =
          item.result.objectKey?.trim() ||
          (item.result.fullUrl ? objectKeyFromMediaUrl(item.result.fullUrl) : null)
        const signed = objectKey ? getMediaPair(objectKey)?.url : null
        const url = signed || item.result.fullUrl
        if (!url) return []
        return [{ id: item.key, url, alt: `${detailTitle} · #${item.index}` }]
      })
      const index = gallery.findIndex((item) => item.id === row.key)
      if (gallery.length > 0 && index >= 0) {
        mediaLb.presentStillGallery(
          gallery.map((item) => ({ url: item.url, alt: item.alt })),
          index,
        )
        return
      }

      if (key) {
        await mediaLb.openStillByKey({ token: auth, objectKey: key, title })
        return
      }
      if (!result.fullUrl) return
      const fresh = await refreshJobInList(row.jobId)
      const next =
        (fresh
          ? buildJobDetailRows(fresh).find((item) => item.key === row.key)?.result
          : null) ?? result
      if (!next.fullUrl) return
      mediaLb.presentStill({ url: next.fullUrl, alt: title })
    },
    [detailRows, detailTitle, mediaLb, refreshJobInList, requireToken],
  )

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
            onClick={() => void reloadJobs()}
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
                onPreviewSlot={openPreviewSlot}
                onOpenDetail={() => void openDetail(job)}
                onRegenerate={
                  canRegenerateJob(job)
                    ? (slot) => void regenerateJob(job, slot)
                    : undefined
                }
                stopping={stoppingId === job.id}
                onStop={
                  canStopJob(job) ? () => void stopJob(job, false) : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
          shared Dialog/ModalConfirm use position:fixed without their own portal. */}
      {createPortal(
        <>
          <ModalConfirm
            open={stopConfirm != null}
            title="确认停止任务？"
            description="任务已产生扣费，如现在取消则不会退还积分"
            confirmLabel="停止"
            cancelLabel="继续等待"
            danger
            busy={stoppingId != null}
            onCancel={() => {
              if (stoppingId) return
              setStopConfirm(null)
            }}
            onConfirm={() => {
              if (!stopConfirm) return
              void stopJob(stopConfirm, true)
            }}
          />

          <JobDetailDialog
            open={detailJobId != null}
            title={detailTitle || '任务'}
            loading={detailLoading}
            rows={detailRows}
            onClose={closeDetail}
            onPreviewRef={previewDetailRef}
            onPreviewResult={previewDetailResult}
          />

          {mediaLb.host}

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
        </>,
        document.body,
      )}
    </Page>
  )
}
