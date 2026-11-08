import {
  isAbnormalJobStatus,
  isTerminalJobStatus,
  jobStatusLabelZh,
  resolveExpectedOutputCount,
  type Job,
  type JobOutput,
} from '@vertexidea/shared'

export type JobKindFilter = 'all' | 'image' | 'video'

export type StatusFilterKey =
  | 'all'
  | 'active'
  | 'partial'
  | 'failed'
  | 'succeeded'
  | 'archived'

/**
 * Thumb slot state machine — progress overlay only for `running`.
 * Stale `job.progress` on failed/cancelled must never map to a loading fill.
 */
export type ThumbSlotPhase = 'pending' | 'running' | 'ready' | 'failed'

export type ThumbSlot = {
  key: string
  phase: ThumbSlotPhase
  /** 0..100 fill for `running` only; ignored for other phases. */
  fillPct: number
  output: JobOutput | null
  isVideo: boolean
  /** Compact status chip on failed empty slots (失败 / 已取消 / 无产出). */
  failBadge: string | null
  /** Longer error or status text shown under the badge. */
  failLabel: string | null
}

export function jobKind(job: Job): 'image' | 'video' {
  return job.module === 'videogen' ? 'video' : 'image'
}

export function matchesKind(job: Job, kind: JobKindFilter): boolean {
  if (kind === 'all') return true
  return jobKind(job) === kind
}

export function matchesStatus(job: Job, key: StatusFilterKey): boolean {
  switch (key) {
    case 'all':
      return true
    case 'active':
      return job.status === 'queued' || job.status === 'running'
    case 'partial':
      return job.status === 'partial'
    case 'failed':
      return isAbnormalJobStatus(job.status)
    case 'succeeded':
      return job.status === 'succeeded'
    case 'archived':
      return job.status === 'archived'
    default:
      return true
  }
}

/**
 * Slot count is server authority (`expectedOutputCount`), never a FE feature map.
 * After success, prefer actual outputs so partial upstream returns stay honest.
 */
export function expectedSlotCount(job: Job): number {
  const authoritative =
    typeof job.expectedOutputCount === 'number' &&
    Number.isFinite(job.expectedOutputCount) &&
    job.expectedOutputCount >= 1
      ? Math.trunc(job.expectedOutputCount)
      : resolveExpectedOutputCount({
          module: job.module,
          feature: job.feature,
          input: job.input,
        })

  if (job.status === 'succeeded' || job.status === 'archived') {
    return Math.max(job.outputs.length, 1)
  }
  return Math.max(authoritative, job.outputs.length, 1)
}

function clampProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0
  return Math.min(100, Math.max(0, progress))
}

/**
 * Header progress bar width — never echo stale % on abnormal terminal jobs.
 */
export function jobDisplayProgress(job: Job): number {
  if (isAbnormalJobStatus(job.status)) return 0
  if (job.status === 'succeeded' || job.status === 'archived') return 100
  return clampProgress(job.progress)
}

function slotFailBadge(job: Job): string {
  if (isAbnormalJobStatus(job.status)) return jobStatusLabelZh(job.status)
  return '无产出'
}

function slotFailLabel(job: Job): string {
  const err = job.errorMessage?.trim()
  if (err) return err
  return jobStatusLabelZh(job.status)
}

/**
 * Map a job + index into a single slot phase.
 * Progress-derived fill applies only while the job is non-terminal (queued/running/partial).
 */
export function buildThumbSlots(job: Job): ThumbSlot[] {
  const total = expectedSlotCount(job)
  const videoJob = jobKind(job) === 'video'
  const terminal = isTerminalJobStatus(job.status)
  const progress = clampProgress(job.progress)
  // Ignore progress for terminal jobs so stale DB values (e.g. 90 after download fail)
  // cannot paint a loading overlay.
  const doneExact = terminal ? 0 : (total * progress) / 100
  const doneFloor = Math.floor(doneExact)
  const partial = Math.round((doneExact - doneFloor) * 100)

  return Array.from({ length: total }, (_, i) => {
    const output = job.outputs[i] ?? null
    const hasUrl = Boolean(output?.url)
    const key = output?.id ?? `${job.id}:slot:${i}`
    const isVideo = output?.kind === 'video' || (!output && videoJob)

    if (hasUrl) {
      return {
        key,
        phase: 'ready' as const,
        fillPct: 100,
        output,
        isVideo,
        failBadge: null,
        failLabel: null,
      }
    }

    // Terminal without artifact: never show in-progress water/% .
    if (terminal) {
      return {
        key,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo,
        failBadge: slotFailBadge(job),
        failLabel: slotFailLabel(job),
      }
    }

    // Non-terminal: pending (queued / not yet this slot) vs running (active fill).
    const fill =
      i < doneFloor
        ? 100
        : i === doneFloor
          ? progress === 0
            ? 0
            : Math.max(partial, 6)
          : 0

    // URL-less slots with fill stay "running" until the artifact lands — never "ready".
    if (fill > 0) {
      return {
        key,
        phase: 'running' as const,
        fillPct: fill,
        output: null,
        isVideo,
        failBadge: null,
        failLabel: null,
      }
    }

    return {
      key,
      phase: 'pending' as const,
      fillPct: 0,
      output: null,
      isVideo,
      failBadge: null,
      failLabel: null,
    }
  })
}

export function jobTitle(job: Job): string {
  if (job.module === 'videogen' && job.feature === 'generate') return '视频生成'
  if (job.module === 'replicate' && job.feature === 'generate') return '复刻生成'
  if (job.module === 'effectgen') return '效果生成'
  const featureLabels: Record<string, string> = {
    creative: '创意生图',
    'bg-replace': '背景替换',
    'product-set': '商品套图',
    selling: '卖点合图',
    generate: '生成',
    pack: '数据包',
    product: '新产品',
    template: '模板',
    export: '打包导出',
    effect: '效果图',
  }
  return featureLabels[job.feature] ?? `${job.module}/${job.feature}`
}

export function statusLabel(status: Job['status']): string {
  return jobStatusLabelZh(status)
}

export function statusTone(
  status: Job['status'],
): 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' {
  switch (status) {
    case 'succeeded':
      return 'ok'
    case 'failed':
    case 'cancelled':
      return 'danger'
    case 'partial':
      return 'warn'
    case 'archived':
      return 'neutral'
    default:
      return 'accent'
  }
}

export function formatUpdatedAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function downloadUrl(url: string, filename: string): void {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}
