import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { X, cx } from '@vertexidea/ui'
import {
  downloadExportImages,
  EXPORT_BATCH_MAX_ITEMS,
  type ExportClientItem,
  type ExportDownloadProgress,
} from './export-download'
import styles from './transfer-progress.module.css'

type JobPhase = ExportDownloadProgress['phase'] | 'done' | 'error'

type DownloadJob = {
  id: string
  label: string | null
  phase: JobPhase
  done: number
  total: number
  percent: number
  error: string | null
}

type RunZipDownloadInput = {
  token: string
  items: ExportClientItem[]
  zipFilename?: string
  forceZip?: boolean
}

type ExportDownloadContextValue = {
  busy: boolean
  runZipDownload: (input: RunZipDownloadInput) => Promise<void>
}

const ExportDownloadContext = createContext<ExportDownloadContextValue | null>(
  null,
)

const DONE_HOLD_MS = 800

function isRunningPhase(phase: JobPhase): boolean {
  return phase !== 'done' && phase !== 'error'
}

function titleLabel(job: DownloadJob): string {
  const name = job.label?.trim()
  switch (job.phase) {
    case 'fetching':
      return name ? `下载中 · ${name}` : '下载中 · 拉取图片'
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

export function ExportDownloadProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const dismissTimersRef = useRef<Map<string, number>>(new Map())

  const clearDismissTimer = useCallback((id: string) => {
    const timer = dismissTimersRef.current.get(id)
    if (timer != null) {
      window.clearTimeout(timer)
      dismissTimersRef.current.delete(id)
    }
  }, [])

  const removeJob = useCallback(
    (id: string) => {
      clearDismissTimer(id)
      setJobs((prev) => prev.filter((job) => job.id !== id))
    },
    [clearDismissTimer],
  )

  const patchJob = useCallback((id: string, patch: Partial<DownloadJob>) => {
    setJobs((prev) =>
      prev.map((job) => (job.id === id ? { ...job, ...patch } : job)),
    )
  }, [])

  const scheduleDismiss = useCallback(
    (id: string) => {
      clearDismissTimer(id)
      const timer = window.setTimeout(() => {
        dismissTimersRef.current.delete(id)
        setJobs((prev) => prev.filter((job) => job.id !== id))
      }, DONE_HOLD_MS)
      dismissTimersRef.current.set(id, timer)
    },
    [clearDismissTimer],
  )

  const runZipDownload = useCallback(
    async (input: RunZipDownloadInput) => {
      const items = input.items.filter(Boolean)
      if (items.length === 0) throw new Error('请至少选择 1 张图片')
      if (items.length > EXPORT_BATCH_MAX_ITEMS) {
        throw new Error(`一次最多打包 ${EXPORT_BATCH_MAX_ITEMS} 张`)
      }

      const id = crypto.randomUUID()
      const label =
        input.zipFilename?.trim() ||
        (items.length === 1 ? items[0]?.filename?.trim() || null : null)
      setJobs((prev) => [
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
            patchJob(id, {
              phase: p.phase,
              done: p.done,
              total: p.total,
              percent: p.percent,
              error: null,
            })
          },
        })
        patchJob(id, {
          phase: 'done',
          percent: 100,
          done: items.length,
          error: null,
        })
        scheduleDismiss(id)
      } catch (e) {
        const message = e instanceof Error ? e.message : '下载失败'
        patchJob(id, { phase: 'error', error: message })
      }
    },
    [patchJob, scheduleDismiss],
  )

  const value = useMemo<ExportDownloadContextValue>(
    () => ({
      busy: jobs.some((job) => isRunningPhase(job.phase)),
      runZipDownload,
    }),
    [jobs, runZipDownload],
  )

  return (
    <ExportDownloadContext.Provider value={value}>
      {children}
      {jobs.length > 0 ? (
        <div className={cx(styles.stack, styles.stackDownload)} aria-live="polite">
          {jobs.map((job) => {
            const running = isRunningPhase(job.phase)
            return (
              <section key={job.id} className={styles.card}>
                <div className={styles.row}>
                  <p className={styles.title}>{titleLabel(job)}</p>
                  <span className={styles.count}>
                    {job.done}/{job.total}
                  </span>
                  {!running ? (
                    <button
                      type="button"
                      className={styles.close}
                      aria-label="关闭进度"
                      onClick={() => removeJob(job.id)}
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
                {job.phase !== 'error' ? (
                  <div
                    className={styles.track}
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={job.percent}
                  >
                    <div
                      className={cx(
                        styles.bar,
                        job.phase === 'done' && styles.barDone,
                      )}
                      style={{
                        width: `${Math.max(0, Math.min(100, job.percent))}%`,
                      }}
                    />
                  </div>
                ) : null}
                {job.error ? (
                  <p className={styles.fail} title={job.error}>
                    {job.error}
                  </p>
                ) : null}
              </section>
            )
          })}
        </div>
      ) : null}
    </ExportDownloadContext.Provider>
  )
}

export function useExportDownload(): ExportDownloadContextValue {
  const ctx = useContext(ExportDownloadContext)
  if (!ctx) {
    throw new Error('useExportDownload must be used within ExportDownloadProvider')
  }
  return ctx
}
