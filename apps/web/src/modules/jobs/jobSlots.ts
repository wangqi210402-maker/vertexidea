import {
  JobRole,
  isAbnormalJobStatus,
  isTerminalJobStatus,
  isWhiteBgAngleId,
  jobStatusLabelZh,
  modelWhitePosesForRounds,
  modelWhiteRounds,
  modelWhiteThumbViews,
  resolveExpectedOutputCount,
  WHITE_BG_ANGLE_IDS,
  whiteBgDeliverySlots,
  whiteBgRounds,
  whiteBgThumbViews,
  type Job,
  type JobOutput,
  type JobUnitSummary,
  type WhiteBgAngleId,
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
  /** Replaces the percent / 排队中 label while a white-bg slot is in flight. */
  hint?: string | null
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
 * Batch parents use per-unit status/progress (never divide one scalar across N).
 * White-bg slots follow the angle, not progress fill: recognition, then each still.
 * Unit / legacy jobs keep progress-derived fill while non-terminal.
 */
export function buildThumbSlots(job: Job): ThumbSlot[] {
  if (
    job.role === JobRole.Batch &&
    Array.isArray(job.units) &&
    job.units.length > 0
  ) {
    return buildThumbSlotsFromUnits(job, job.units)
  }
  if (job.module === 'effectgen' && job.feature === 'white-bg') {
    return buildWhiteBgThumbSlots(job)
  }
  if (job.module === 'effectgen' && job.feature === 'model-white') {
    return buildModelWhiteThumbSlots(job)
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
        key: slotKey,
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
      key: slotKey,
      phase: 'running' as const,
      fillPct: view.view === 'recognize' ? 18 : 36,
      output: null,
      isVideo: false,
      failBadge: null,
      failLabel: null,
      hint: view.view === 'recognize' ? '识图中' : '生成中',
    }
  })
}

function buildModelWhiteThumbSlots(job: Job): ThumbSlot[] {
  const views = modelWhiteThumbViews({
    status: job.status,
    progress: job.progress,
    poses: modelWhitePosesForRounds(modelWhiteRounds(job.input)),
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
        key: `${job.id}:slot:${view.pose}`,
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
      key: `${job.id}:slot:${view.pose}`,
      phase: 'running' as const,
      fillPct: view.view === 'recognize' ? 18 : 36,
      output: null,
      isVideo: false,
      failBadge: null,
      failLabel: null,
      hint: view.view === 'recognize' ? '识图中' : '生成中',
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

function buildThumbSlotsFromUnits(
  job: Job,
  units: JobUnitSummary[],
): ThumbSlot[] {
  const videoJob = jobKind(job) === 'video'
  const byIndex = new Map<number, JobUnitSummary>()
  for (const u of units) byIndex.set(u.index, u)
  const total = Math.max(expectedSlotCount(job), units.length, 1)

  return Array.from({ length: total }, (_, i) => {
    const unit = byIndex.get(i) ?? units[i] ?? null
    const output = unit?.outputs[0] ?? job.outputs[i] ?? null
    const hasUrl = Boolean(output?.url)
    const key = output?.id ?? unit?.id ?? `${job.id}:slot:${i}`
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

    if (!unit) {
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

    if (isAbnormalJobStatus(unit.status) || isTerminalJobStatus(unit.status)) {
      return {
        key,
        phase: 'failed' as const,
        fillPct: 0,
        output: null,
        isVideo,
        failBadge: isAbnormalJobStatus(unit.status)
          ? jobStatusLabelZh(unit.status)
          : '无产出',
        failLabel: unit.errorMessage?.trim() || jobStatusLabelZh(unit.status),
      }
    }

    if (unit.status === 'running') {
      const fill = Math.max(clampProgress(unit.progress), 6)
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

    // queued (or unexpected non-terminal)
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
  if (job.role === JobRole.Batch) {
    const n = Math.max(job.expectedOutputCount, job.units?.length ?? 0, 1)
    if (job.module === 'effectgen') return `商品套图 · ${n} 张`
    return `批次任务 · ${n} 张`
  }
  if (job.module === 'videogen' && job.feature === 'generate') return '视频生成'
  if (job.module === 'replicate' && job.feature === 'generate') return '复刻生成'
  if (job.module === 'effectgen' && job.feature === 'white-bg') return '白底图'
  if (job.module === 'effectgen' && job.feature === 'model-white') return '白底模特'
  if (job.module === 'effectgen') return '效果生成'
  const featureLabels: Record<string, string> = {
    creative: '创意生图',
    'bg-replace': '背景替换',
    'product-set': '商品套图',
    selling: '卖点合图',
    'white-bg': '白底图',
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
