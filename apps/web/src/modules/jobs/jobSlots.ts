import {
  JobRole,
  batchCardCells,
  batchCardCount,
  isAbnormalJobStatus,
  isTerminalJobStatus,
  isWhiteBgAngleId,
  jobCardTitle,
  jobSlotPhase,
  jobStatusLabelZh,
  buyerShowCount,
  buyerShowShotIds,
  buyerShowThumbViews,
  modelWhiteDeliveryPoses,
  modelWhiteThumbViews,
  resolveExpectedOutputCount,
  WHITE_BG_ANGLE_IDS,
  whiteBgDeliverySlots,
  whiteBgRounds,
  whiteBgThumbViews,
  type BatchCardCell,
  type Job,
  type JobOutput,
  type WhiteBgAngleId,
} from '@vertexidea/shared'
import { formatDateTimeShort } from '../../lib/datetime'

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
  /** Replaces the percent / 排队中 label while a white-bg slot is in flight. */
  hint?: string | null
  /**
   * Which still this thumb is. Regenerate submits this still, not the group.
   * Count-based jobs omit it and narrow `count` instead.
   */
  regen?: {
    angle?: string
    pose?: string
  }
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
 * Batch parents: one cell per unit via shared `batchCardCells` / `batchCardCount`
 * (never pad from parent `job.outputs`).
 * White-bg slots follow the angle, not progress fill: recognition, then each still.
 * Fan-out jobs with `tasks` show each queue message on its own.
 * A single task keeps the parent progress on its one slot.
 */
export function buildThumbSlots(job: Job): ThumbSlot[] {
  if (job.role === JobRole.Batch) {
    return buildBatchThumbSlots(job)
  }
  if (job.module === 'effectgen' && job.feature === 'white-bg') {
    return buildWhiteBgThumbSlots(job)
  }
  if (job.module === 'effectgen' && job.feature === 'model-white') {
    return buildModelWhiteThumbSlots(job)
  }
  if (job.module === 'effectgen' && job.feature === 'buyer-show') {
    return buildBuyerShowThumbSlots(job)
  }
  if (job.tasks && job.tasks.length > 0) {
    return buildTaskThumbSlots(job)
  }
  return buildProgressThumbSlots(job)
}

function whiteBgSlotsForJob(job: Job) {
  const input = job.input
  let angles: WhiteBgAngleId[] = [...WHITE_BG_ANGLE_IDS]
  let rounds = 1
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const bag = input as { angles?: unknown; rounds?: unknown }
    if (Array.isArray(bag.angles)) {
      const picked = bag.angles.filter(
        (id): id is WhiteBgAngleId =>
          typeof id === 'string' && isWhiteBgAngleId(id),
      )
      if (picked.length > 0) {
        angles = WHITE_BG_ANGLE_IDS.filter((id) => picked.includes(id))
      }
    }
    try {
      rounds = whiteBgRounds(bag)
    } catch {
      rounds = 1
    }
  } else {
    const total = expectedSlotCount(job)
    angles = WHITE_BG_ANGLE_IDS.slice(
      0,
      Math.min(total, WHITE_BG_ANGLE_IDS.length),
    )
  }
  return whiteBgDeliverySlots(angles, rounds)
}

function buildWhiteBgThumbSlots(job: Job): ThumbSlot[] {
  const slots = whiteBgSlotsForJob(job)
  const views = whiteBgThumbViews({
    status: job.status,
    progress: job.progress,
    slots,
    outputs: job.outputs,
  })
  return views.map((view) => {
    const output = view.outputId
      ? (job.outputs.find((item) => item.id === view.outputId) ?? null)
      : null
    const slotKey = `${job.id}:slot:${view.angle}:r${view.round}`
    const regen = { angle: view.angle }
    if (view.view === 'ready' && output?.url) {
      return {
        key: output.id,
        phase: 'ready' as const,
        fillPct: 100,
        output,
        isVideo: false,
        failBadge: null,
        failLabel: null,
        hint: null,
        regen,
      }
    }
    if (view.view === 'failed') {
      return {
        key: slotKey,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo: false,
        failBadge: slotFailBadge(job),
        failLabel: slotFailLabel(job),
        hint: null,
        regen,
      }
    }
    return {
      key: slotKey,
      phase: 'running' as const,
      fillPct: view.view === 'recognize' ? 18 : 36,
      output: null,
      isVideo: false,
      failBadge: null,
      failLabel: null,
      hint: view.view === 'recognize' ? '识图中' : '生成中',
      regen,
    }
  })
}

function buildModelWhiteThumbSlots(job: Job): ThumbSlot[] {
  const views = modelWhiteThumbViews({
    status: job.status,
    progress: job.progress,
    poses: modelWhiteDeliveryPoses(job.input),
    outputs: job.outputs,
  })
  return views.map((view) => {
    const output = view.outputId
      ? (job.outputs.find((item) => item.id === view.outputId) ?? null)
      : null
    const regen = { pose: view.pose }
    if (view.view === 'ready' && output?.url) {
      return {
        key: output.id,
        phase: 'ready' as const,
        fillPct: 100,
        output,
        isVideo: false,
        failBadge: null,
        failLabel: null,
        hint: null,
        regen,
      }
    }
    if (view.view === 'failed') {
      return {
        key: `${job.id}:slot:${view.pose}`,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo: false,
        failBadge: slotFailBadge(job),
        failLabel: slotFailLabel(job),
        hint: null,
        regen,
      }
    }
    return {
      key: `${job.id}:slot:${view.pose}`,
      phase: 'running' as const,
      fillPct: view.view === 'recognize' ? 18 : 36,
      output: null,
      isVideo: false,
      failBadge: null,
      failLabel: null,
      hint: view.view === 'recognize' ? '识图中' : '生成中',
      regen,
    }
  })
}

function buyerShowShotsForJob(job: Job): string[] {
  try {
    return buyerShowShotIds(buyerShowCount(job.input))
  } catch {
    const raw =
      typeof job.expectedOutputCount === 'number' && job.expectedOutputCount >= 1
        ? Math.trunc(job.expectedOutputCount)
        : 1
    return buyerShowShotIds(Math.min(8, Math.max(1, raw)))
  }
}

function buildBuyerShowThumbSlots(job: Job): ThumbSlot[] {
  const views = buyerShowThumbViews({
    status: job.status,
    progress: job.progress,
    shots: buyerShowShotsForJob(job),
    outputs: job.outputs,
  })
  return views.map((view) => {
    const output = view.outputId
      ? (job.outputs.find((item) => item.id === view.outputId) ?? null)
      : null
    if (view.view === 'ready' && output?.url) {
      return {
        key: output.id,
        phase: 'ready' as const,
        fillPct: 100,
        output,
        isVideo: false,
        failBadge: null,
        failLabel: null,
        hint: null,
      }
    }
    if (view.view === 'failed') {
      return {
        key: `${job.id}:slot:${view.shot}`,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo: false,
        failBadge: slotFailBadge(job),
        failLabel: slotFailLabel(job),
        hint: null,
      }
    }
    return {
      key: `${job.id}:slot:${view.shot}`,
      phase: 'running' as const,
      fillPct: view.view === 'recognize' ? 18 : 36,
      output: null,
      isVideo: false,
      failBadge: null,
      failLabel: null,
      hint: view.view === 'recognize' ? '识别中' : '生成中',
    }
  })
}

function outputForTask(job: Job, index: number): JobOutput | null {
  const indexed = job.outputs.find((item) => item.meta?.index === index)
  if (indexed) return indexed
  if (job.outputs.some((item) => typeof item.meta?.index === 'number')) return null
  return job.outputs[index] ?? null
}

/** One card cell per queue message. A finished image shows on its own. */
function buildTaskThumbSlots(job: Job): ThumbSlot[] {
  const tasks = job.tasks ?? []
  const videoJob = jobKind(job) === 'video'
  return tasks.map((task) => {
    const output = outputForTask(job, task.index)
    const hasUrl = Boolean(output?.url)
    const phase = jobSlotPhase({ state: task.state, hasOutput: hasUrl })
    const key = output?.id ?? `${job.id}:slot:${task.index}`
    const isVideo = output?.kind === 'video' || (!output && videoJob)
    if (phase === 'ready' && output) {
      return {
        key,
        phase: 'ready' as const,
        fillPct: 100,
        output,
        isVideo,
        failBadge: null,
        failLabel: null,
        hint: null,
      }
    }
    if (phase === 'failed') {
      return {
        key,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo,
        failBadge: slotFailBadge(job),
        failLabel: slotFailLabel(job),
        hint: null,
      }
    }
    if (phase === 'running') {
      return {
        key,
        phase: 'running' as const,
        fillPct: 36,
        output: null,
        isVideo,
        failBadge: null,
        failLabel: null,
        hint: jobStatusLabelZh('running'),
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
      hint: null,
    }
  })
}

function buildProgressThumbSlots(job: Job): ThumbSlot[] {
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
        hint: videoJob ? (progress < 50 ? '反推中' : '生成中') : null,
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

/**
 * Batch task-center cards: product preview is one cell per unit.
 * Image only from that unit's persisted outputs — never `job.outputs[i]`.
 */
function buildBatchThumbSlots(job: Job): ThumbSlot[] {
  const videoJob = jobKind(job) === 'video'
  const units = job.units
  if (!units || units.length === 0) {
    const total = batchCardCount(job)
    return Array.from({ length: total }, (_, i) => ({
      key: `${job.id}:slot:${i}`,
      phase: 'pending' as const,
      fillPct: 0,
      output: null,
      isVideo: videoJob,
      failBadge: null,
      failLabel: null,
    }))
  }

  return batchCardCells(units).map((cell) =>
    batchCellToThumbSlot(cell, videoJob),
  )
}

function batchCellToThumbSlot(
  cell: BatchCardCell,
  videoJob: boolean,
): ThumbSlot {
  const output = cell.output
  const hasUrl = Boolean(output?.url)
  const key = output?.id ?? cell.unitId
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

  if (isAbnormalJobStatus(cell.status) || isTerminalJobStatus(cell.status)) {
    return {
      key,
      phase: 'failed' as const,
      fillPct: 0,
      output: null,
      isVideo,
      failBadge: isAbnormalJobStatus(cell.status)
        ? jobStatusLabelZh(cell.status)
        : '无产出',
      failLabel: cell.errorMessage?.trim() || jobStatusLabelZh(cell.status),
    }
  }

  if (cell.status === 'running') {
    return {
      key,
      phase: 'running' as const,
      fillPct: Math.max(clampProgress(cell.progress), 6),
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
}

export function jobTitle(job: Job): string {
  const name = jobCardTitle({
    module: job.module,
    feature: job.feature,
    input: job.input,
  })
  if (job.role === JobRole.Batch) {
    return `${name} · ${batchCardCount(job)} 张`
  }
  return name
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
  return formatDateTimeShort(iso)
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
