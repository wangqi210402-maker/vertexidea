import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { X, cx } from '@vertexidea/ui'
import {
  downloadExportImages,
  EXPORT_BATCH_MAX_ITEMS,
} from '../../modules/products/transfer/export-download'
import {
  dismissProductUploadJob,
  getProductUploadJobs,
  subscribeProductUploadJobs,
} from '../../modules/products/transfer/product-upload-queue'
import {
  dismissTransferUploadJob,
  getTransferUploadJobs,
  subscribeTransferUploadJobs,
} from '../../modules/products/transfer/transfer-upload-queue'
import styles from './media-transfer.module.css'
import type {
  MediaDownloadContextValue,
  MediaDownloadInput,
  MediaDownloadProgress,
} from './types'

type DownloadPhase = MediaDownloadProgress['phase'] | 'done' | 'error'

type DownloadJob = {
  id: string
  label: string | null
  phase: DownloadPhase
  done: number
  total: number
  percent: number
  error: string | null
}

type UploadCardJob = {
  id: string
  label: string
  total: number
  completed: number
  running: boolean
  failures: string[]
  source: 'product' | 'transfer'
}

const MediaDownloadContext = createContext<MediaDownloadContextValue | null>(
  null,
)

const DONE_HOLD_MS = 800
const UPLOAD_DISMISS_MS = 1800
const UPLOAD_DISMISS_FAIL_MS = 4000

const EMPTY_UPLOADS: UploadCardJob[] = []

function isDownloadRunning(phase: DownloadPhase): boolean {
  return phase !== 'done' && phase !== 'error'
}

function downloadTitle(job: DownloadJob): string {
  const name = job.label?.trim()
  switch (job.phase) {
    case 'fetching':
      return name ? `下载中 · ${name}` : '下载中 · 拉取'
    case 'packing':
      return name ? `打包中 · ${name}` : '下载中 · 打包 zip'
    case 'saving':
      return name ? `保存中 · ${name}` : '下载中 · 准备保存'
    case 'done':
      return name ? `下载完成 · ${name}` : '下载完成'
    case 'error':
      return name ? `下载失败 · ${name}` : '下载失败'
    default:
      return name ? `下载中 · ${name}` : '下载中'
  }
}

function buildUploadJobs(): UploadCardJob[] {
  const product = getProductUploadJobs().map((job) => ({
    id: job.id,
    label: job.brand,
    total: job.total,
    completed: job.completed,
    running: job.running,
    failures: job.failures,
    source: 'product' as const,
  }))
  const transfer = getTransferUploadJobs().map((job) => ({
    id: job.id,
    label: job.label,
    total: job.total,
    completed: job.completed,
    running: job.running,
    failures: job.failures,
    source: 'transfer' as const,
  }))
  const next = [...product, ...transfer]
  return next.length === 0 ? EMPTY_UPLOADS : next
}

let uploadSnapshot = buildUploadJobs()

function subscribeUploads(listener: () => void) {
  const onChange = () => {
    uploadSnapshot = buildUploadJobs()
    listener()
  }
  const unsubProduct = subscribeProductUploadJobs(onChange)
  const unsubTransfer = subscribeTransferUploadJobs(onChange)
  return () => {
    unsubProduct()
    unsubTransfer()
  }
}

function getUploadSnapshot() {
  return uploadSnapshot
}

function getServerUploadSnapshot() {
  return EMPTY_UPLOADS
}

function dismissUpload(job: UploadCardJob) {
  if (job.source === 'product') dismissProductUploadJob(job.id)
  else dismissTransferUploadJob(job.id)
}

function TransferFloatCard({
  title,
  done,
  total,
  percent,
  running,
  error,
  failures,
  onClose,
}: {
  title: string
  done: number
  total: number
  percent: number
  running: boolean
  error?: string | null
  failures?: string[]
  onClose?: () => void
}) {
  const countDone = Math.max(0, Math.min(total, Math.floor(done)))
  return (
    <section className={styles.card}>
      <div className={styles.row}>
        <p className={styles.title}>{title}</p>
        <span className={styles.count}>
          {countDone}/{total}
        </span>
        {!running && onClose ? (
          <button
            type="button"
            className={styles.close}
            aria-label="关闭进度"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      {!error ? (
        <div
          className={styles.track}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div
            className={cx(styles.bar, !running && percent >= 100 && styles.barDone)}
            style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
          />
        </div>
      ) : null}
      {error ? (
        <p className={styles.fail} title={error}>
          {error}
        </p>
      ) : null}
      {failures && failures.length > 0 ? (
        <ul className={styles.fails}>
          {failures.map((failure) => (
            <li key={failure} className={styles.fail} title={failure}>
              {failure}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function UploadJobCard({ job }: { job: UploadCardJob }) {
  const percent =
    job.total === 0
      ? 0
      : Math.min(100, Math.round((job.completed / job.total) * 100))
  const doneCount = Math.min(job.total, Math.floor(job.completed))

  useEffect(() => {
    if (job.running) return
    const delay =
      job.failures.length > 0 ? UPLOAD_DISMISS_FAIL_MS : UPLOAD_DISMISS_MS
    const timer = window.setTimeout(() => dismissUpload(job), delay)
    return () => window.clearTimeout(timer)
  }, [job])

  return (
    <TransferFloatCard
      title={
        job.running
          ? doneCount >= job.total && job.total > 0
            ? `收尾中 · ${job.label}`
            : `上传中 · ${job.label}`
          : `上传结束 · ${job.label}`
      }
      done={doneCount}
      total={job.total}
      percent={percent}
      running={job.running}
      failures={job.failures}
      onClose={() => dismissUpload(job)}
    />
  )
}

export function MediaTransferProvider({ children }: { children: ReactNode }) {
  const [downloadJobs, setDownloadJobs] = useState<DownloadJob[]>([])
  const dismissTimersRef = useRef<Map<string, number>>(new Map())
  const uploadJobs = useSyncExternalStore(
    subscribeUploads,
    getUploadSnapshot,
    getServerUploadSnapshot,
  )

  const clearDismissTimer = useCallback((id: string) => {
    const timer = dismissTimersRef.current.get(id)
    if (timer != null) {
      window.clearTimeout(timer)
      dismissTimersRef.current.delete(id)
    }
  }, [])

  const removeDownloadJob = useCallback(
    (id: string) => {
      clearDismissTimer(id)
      setDownloadJobs((prev) => prev.filter((job) => job.id !== id))
    },
    [clearDismissTimer],
  )

  const patchDownloadJob = useCallback(
    (id: string, patch: Partial<DownloadJob>) => {
      setDownloadJobs((prev) =>
        prev.map((job) => (job.id === id ? { ...job, ...patch } : job)),
      )
    },
    [],
  )

  const scheduleDismiss = useCallback(
    (id: string) => {
      clearDismissTimer(id)
      const timer = window.setTimeout(() => {
        dismissTimersRef.current.delete(id)
        setDownloadJobs((prev) => prev.filter((job) => job.id !== id))
      }, DONE_HOLD_MS)
      dismissTimersRef.current.set(id, timer)
    },
    [clearDismissTimer],
  )

  const download = useCallback(
    async (input: MediaDownloadInput) => {
      const items = input.items.filter(Boolean)
      if (items.length === 0) throw new Error('请至少选择 1 张图片')
      if (items.length > EXPORT_BATCH_MAX_ITEMS) {
        throw new Error(`一次最多打包 ${EXPORT_BATCH_MAX_ITEMS} 张`)
      }

      const id = crypto.randomUUID()
      const label =
        input.label?.trim() ||
        input.zipFilename?.trim() ||
        (items.length === 1 ? items[0]?.filename?.trim() || null : null)
      setDownloadJobs((prev) => [
        ...prev,
        {
          id,
          label,
          phase: 'fetching',
          done: 0,
          total: items.length,
          percent: 0,
          error: null,
        },
      ])

      try {
        await downloadExportImages({
          token: input.token,
          items,
          zipFilename: input.zipFilename,
          forceZip: input.forceZip,
          onProgress: (p) => {
            patchDownloadJob(id, {
              phase: p.phase,
              done: p.done,
              total: p.total,
              percent: p.percent,
              error: null,
            })
          },
        })
        patchDownloadJob(id, {
          phase: 'done',
          percent: 100,
          done: items.length,
          error: null,
        })
        scheduleDismiss(id)
      } catch (e) {
        const message = e instanceof Error ? e.message : '下载失败'
        patchDownloadJob(id, { phase: 'error', error: message })
        throw e
      }
    },
    [patchDownloadJob, scheduleDismiss],
  )

  const value = useMemo<MediaDownloadContextValue>(
    () => ({
      busy: downloadJobs.some((job) => isDownloadRunning(job.phase)),
      download,
      runZipDownload: download,
    }),
    [downloadJobs, download],
  )

  const showFloat = downloadJobs.length > 0 || uploadJobs.length > 0

  return (
    <MediaDownloadContext.Provider value={value}>
      {children}
      {showFloat ? (
        <div className={styles.stack} aria-live="polite">
          {downloadJobs.map((job) => {
            const running = isDownloadRunning(job.phase)
            return (
              <TransferFloatCard
                key={`dl-${job.id}`}
                title={downloadTitle(job)}
                done={job.done}
                total={job.total}
                percent={job.percent}
                running={running}
                error={job.error}
                onClose={
                  running ? undefined : () => removeDownloadJob(job.id)
                }
              />
            )
          })}
          {uploadJobs.map((job) => (
            <UploadJobCard key={`up-${job.source}-${job.id}`} job={job} />
          ))}
        </div>
      ) : null}
    </MediaDownloadContext.Provider>
  )
}

export function useMediaDownload(): MediaDownloadContextValue {
  const ctx = useContext(MediaDownloadContext)
  if (!ctx) {
    throw new Error('useMediaDownload must be used within MediaTransferProvider')
  }
  return ctx
}

/** @deprecated Prefer useMediaDownload — alias for product library. */
export function useExportDownload(): MediaDownloadContextValue {
  return useMediaDownload()
}

/** @deprecated Prefer MediaTransferProvider. */
export const ExportDownloadProvider = MediaTransferProvider
