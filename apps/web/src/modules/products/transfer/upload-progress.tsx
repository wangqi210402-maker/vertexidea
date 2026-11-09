import { useEffect, useSyncExternalStore } from 'react'
import { X } from '@vertexidea/ui'
import {
  dismissProductUploadJob,
  getProductUploadJobs,
  subscribeProductUploadJobs,
} from './product-upload-queue'
import {
  dismissTransferUploadJob,
  getTransferUploadJobs,
  subscribeTransferUploadJobs,
} from './transfer-upload-queue'
import styles from './transfer-progress.module.css'

type ProgressJob = {
  id: string
  label: string
  total: number
  completed: number
  running: boolean
  failures: string[]
  kind: 'product' | 'transfer'
}

const EMPTY_JOBS: ProgressJob[] = []
const AUTO_DISMISS_MS = 1800
const AUTO_DISMISS_WITH_FAILURES_MS = 4000

function buildJobs(): ProgressJob[] {
  const product = getProductUploadJobs().map((job) => ({
    id: job.id,
    label: job.brand,
    total: job.total,
    completed: job.completed,
    running: job.running,
    failures: job.failures,
    kind: 'product' as const,
  }))
  const transfer = getTransferUploadJobs().map((job) => ({
    id: job.id,
    label: job.label,
    total: job.total,
    completed: job.completed,
    running: job.running,
    failures: job.failures,
    kind: 'transfer' as const,
  }))
  const next = [...product, ...transfer]
  return next.length === 0 ? EMPTY_JOBS : next
}

let snapshot = buildJobs()

function subscribe(listener: () => void) {
  const onChange = () => {
    snapshot = buildJobs()
    listener()
  }
  const unsubProduct = subscribeProductUploadJobs(onChange)
  const unsubTransfer = subscribeTransferUploadJobs(onChange)
  return () => {
    unsubProduct()
    unsubTransfer()
  }
}

function getJobs(): ProgressJob[] {
  return snapshot
}

function emptyJobs(): ProgressJob[] {
  return EMPTY_JOBS
}

function dismissJob(job: ProgressJob) {
  if (job.kind === 'product') dismissProductUploadJob(job.id)
  else dismissTransferUploadJob(job.id)
}

export function ProductUploadProgress() {
  const jobs = useSyncExternalStore(subscribe, getJobs, emptyJobs)
  if (jobs.length === 0) return null

  return (
    <div className={styles.stack} aria-live="polite">
      {jobs.map((job) => (
        <UploadJobCard key={`${job.kind}-${job.id}`} job={job} />
      ))}
    </div>
  )
}

function UploadJobCard({ job }: { job: ProgressJob }) {
  const percent =
    job.total === 0
      ? 0
      : Math.min(100, Math.round((job.completed / job.total) * 100))
  const doneCount = Math.min(job.total, Math.floor(job.completed))

  useEffect(() => {
    if (job.running) return
    const delay =
      job.failures.length > 0
        ? AUTO_DISMISS_WITH_FAILURES_MS
        : AUTO_DISMISS_MS
    const timer = window.setTimeout(() => dismissJob(job), delay)
    return () => window.clearTimeout(timer)
  }, [job.id, job.kind, job.running, job.failures.length])

  return (
    <section className={styles.card}>
      <div className={styles.row}>
        <p className={styles.title}>
          {job.running
            ? doneCount >= job.total && job.total > 0
              ? '收尾中'
              : '上传中'
            : '上传结束'}{' '}
          · {job.label}
        </p>
        <span className={styles.count}>
          {doneCount}/{job.total}
        </span>
        {job.running ? null : (
          <button
            type="button"
            className={styles.close}
            aria-label="关闭进度"
            onClick={() => dismissJob(job)}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <div className={styles.track}>
        <div className={styles.bar} style={{ width: `${percent}%` }} />
      </div>
      {job.failures.length > 0 ? (
        <ul className={styles.fails}>
          {job.failures.map((failure) => (
            <li key={failure} className={styles.fail} title={failure}>
              {failure}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
