import { EFFECT_OUTPUT_COUNT_MAX } from '../domain/effectgen.js'
import { CREATIVE_OUTPUT_COUNT_MAX } from '../domain/imagegen-creative.js'
import { modelStudioBillableCount } from '../domain/model-studio.js'
import { buyerShowBillableCount } from '../domain/buyer-show.js'
import { modelWhiteBillablePoseCount } from '../domain/model-white.js'
import { whiteBgBillableAngleCount } from '../domain/white-bg.js'
import type { FeatureId, ModuleId } from '../modules/ids.js'

export const JobStatus = {
  Queued: 'queued',
  Running: 'running',
  Partial: 'partial',
  Succeeded: 'succeeded',
  Failed: 'failed',
  Cancelled: 'cancelled',
  Archived: 'archived',
} as const

export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus]

export type JobOutput = {
  id: string
  kind: 'image' | 'video' | 'file' | 'json' | 'other'
  /** Signed original for lightbox / download. */
  url?: string
  /** Signed web preview for job thumbs; falls back to `url`. */
  thumbUrl?: string
  objectKey?: string | null
  thumbObjectKey?: string | null
  mimeType?: string
  width?: number
  height?: number
  durationMs?: number
  meta?: Record<string, unknown>
}

/**
 * Default unit-job output ceiling when a feature has no dedicated max.
 * Creative imagegen allows 1–`CREATIVE_OUTPUT_COUNT_MAX`; effect stills are
 * capped at `EFFECT_OUTPUT_COUNT_MAX` (currently 1). UI must never invent slots
 * beyond server authority.
 * Batch parents carry N via `expectedOutputCount` / `units` — not via unit `count`.
 */
export const JOB_MAX_OUTPUTS_PHASE_A = 1 as const

/** Hard cap on matrix / batch size (server rejects above this). */
export const JOB_BATCH_MAX_UNITS = 64 as const

export const JobRole = {
  Batch: 'batch',
  Unit: 'unit',
} as const

export type JobRole = (typeof JobRole)[keyof typeof JobRole]

/**
 * One queued generation inside a fan-out job. State is the queue message,
 * not a slice of the parent percent.
 */
export type JobTaskState = 'waiting' | 'active' | 'completed' | 'failed'

export type JobTask = {
  index: number
  state: JobTaskState
}

/** Slot phase from that task's own queue state and whether its image is stored. */
export function jobSlotPhase(args: {
  state: JobTaskState
  hasOutput: boolean
}): 'ready' | 'running' | 'pending' | 'failed' {
  if (args.hasOutput) return 'ready'
  if (args.state === 'failed') return 'failed'
  if (args.state === 'active' || args.state === 'completed') return 'running'
  return 'pending'
}

/** Ordered child summary for a batch parent — task-center slot authority. */
export type JobUnitSummary = {
  id: string
  index: number
  status: JobStatus
  progress: number
  outputs: JobOutput[]
  errorMessage?: string | null
}

export type Job = {
  id: string
  module: ModuleId
  feature: FeatureId
  status: JobStatus
  /** 0..100 authoritative progress from server. */
  progress: number
  /** Integer points charged for this job (server authority). */
  costPoints: number
  /**
   * Authoritative expected output count for this job (normalized at create).
   * Task-center thumb slots MUST use this — never hardcode feature→N maps.
   * For `role=batch`, equals unit count (not Phase A clamped).
   */
  expectedOutputCount: number
  /** `batch` = task-center row with children; `unit` = executable generation. */
  role: JobRole
  /** Set on unit children; null/undefined on roots. */
  parentId?: string | null
  /** Only on `role=batch`: ordered unit summaries for multi-thumb UI. */
  units?: JobUnitSummary[]
  /**
   * Fan-out queue messages for this job, one per expected still.
   * Applied on read from the queue, never from the parent progress number.
   */
  tasks?: JobTask[]
  createdAt: string
  updatedAt: string
  /** Feature-specific input DTO; narrowed per feature schema. */
  input: unknown
  outputs: JobOutput[]
  errorMessage?: string | null
}

export type CreateJobRequest = {
  module: ModuleId
  feature: FeatureId
  input: unknown
}

export type CreateJobBatchRequest = {
  module: ModuleId
  feature: FeatureId
  /** Ordered execution units; each `input` matches a normal createJob body.input. */
  items: Array<{ input: unknown }>
  /** Optional display metadata (e.g. product-set note). */
  meta?: Record<string, unknown>
}

export type CreateJobBatchResponse = {
  job: Job
}

export type JobListQuery = {
  module?: ModuleId
  feature?: FeatureId
  status?: JobStatus | JobStatus[]
  page?: number
  pageSize?: number
  cursor?: string | null
}

export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  JobStatus.Succeeded,
  JobStatus.Failed,
  JobStatus.Cancelled,
  JobStatus.Archived,
] as const

export function isTerminalJobStatus(status: JobStatus): boolean {
  return (TERMINAL_JOB_STATUSES as readonly string[]).includes(status)
}

function asPositiveInt(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  const n = Math.trunc(raw)
  return n >= 1 ? n : fallback
}

function maxOutputsForModule(module: string, feature?: string): number {
  if (module === 'videogen') return 1
  if (module === 'effectgen') {
    return feature === 'effect' ? EFFECT_OUTPUT_COUNT_MAX : 1
  }
  if (module === 'imagegen' && feature === 'creative') {
    return CREATIVE_OUTPUT_COUNT_MAX
  }
  return JOB_MAX_OUTPUTS_PHASE_A
}

/**
 * Derive expected outputs from module + input. Pure; safe for api + web.
 * Clamps client `count`/`n` to the phase/module ceiling so task center
 * never paints N ghost slots for a 1-output job.
 */
export function resolveExpectedOutputCount(args: {
  module: string
  feature?: string
  input?: unknown
}): number {
  const bag =
    args.input && typeof args.input === 'object' && !Array.isArray(args.input)
      ? (args.input as Record<string, unknown>)
      : {}
  if (args.module === 'effectgen' && args.feature === 'white-bg') {
    return whiteBgBillableAngleCount(bag)
  }
  if (args.module === 'effectgen' && args.feature === 'model-white') {
    return modelWhiteBillablePoseCount(bag)
  }
  if (args.module === 'effectgen' && args.feature === 'buyer-show') {
    return buyerShowBillableCount(bag)
  }
  if (args.module === 'effectgen' && args.feature === 'model-studio') {
    return modelStudioBillableCount(bag)
  }
  const requested = asPositiveInt(
    bag.expectedOutputCount ?? bag.count ?? bag.n,
    1,
  )
  const max = maxOutputsForModule(args.module, args.feature)
  return Math.min(max, requested)
}

/**
 * Normalize create payload: stamp authoritative `count` / `expectedOutputCount`
 * into input so list/detail/worker share one identity for output cardinality.
 */
export function normalizeJobCreateInput(args: {
  module: string
  feature: string
  input?: unknown
}): { input: Record<string, unknown>; expectedOutputCount: number } {
  const base =
    args.input && typeof args.input === 'object' && !Array.isArray(args.input)
      ? { ...(args.input as Record<string, unknown>) }
      : {}
  const expectedOutputCount = resolveExpectedOutputCount({
    module: args.module,
    feature: args.feature,
    input: base,
  })
  return {
    input: {
      ...base,
      count: expectedOutputCount,
      expectedOutputCount,
    },
    expectedOutputCount,
  }
}

/** Chinese status labels — shared FE/BE vocabulary (failed ≠ cancelled). */
export function jobStatusLabelZh(status: JobStatus): string {
  switch (status) {
    case JobStatus.Queued:
      return '排队中'
    case JobStatus.Running:
      return '执行中'
    case JobStatus.Partial:
      return '部分完成'
    case JobStatus.Succeeded:
      return '已完成'
    case JobStatus.Failed:
      return '失败'
    case JobStatus.Cancelled:
      return '已取消'
    case JobStatus.Archived:
      return '已归档'
    default:
      return status
  }
}

export function isAbnormalJobStatus(status: JobStatus): boolean {
  return status === JobStatus.Failed || status === JobStatus.Cancelled
}

const ACTIVE_ROLLUP: ReadonlySet<string> = new Set([
  JobStatus.Queued,
  JobStatus.Running,
])

/**
 * Pure rollup of batch parent status/progress from unit children.
 * Active children ⇒ parent stays non-terminal; mixed success/fail ⇒ partial.
 */
export function rollupBatchFromUnits(
  units: ReadonlyArray<{ status: JobStatus; progress: number }>,
): { status: JobStatus; progress: number } {
  const n = units.length
  if (n < 1) {
    return { status: JobStatus.Failed, progress: 0 }
  }

  let progressSum = 0
  let active = 0
  let running = 0
  let succeeded = 0
  let failed = 0

  for (const u of units) {
    const p =
      typeof u.progress === 'number' && Number.isFinite(u.progress)
        ? Math.min(100, Math.max(0, u.progress))
        : 0
    progressSum += p
    if (ACTIVE_ROLLUP.has(u.status)) {
      active += 1
      if (u.status === JobStatus.Running) running += 1
    } else if (
      u.status === JobStatus.Succeeded ||
      u.status === JobStatus.Archived
    ) {
      succeeded += 1
    } else if (isAbnormalJobStatus(u.status)) {
      failed += 1
    } else if (u.status === JobStatus.Partial) {
      // Nested partial should not appear on units; treat as active-ish success mix.
      succeeded += 1
      failed += 1
    }
  }

  const progress = Math.floor(progressSum / n)

  if (active > 0) {
    if (running > 0 || succeeded > 0 || failed > 0) {
      return { status: JobStatus.Running, progress }
    }
    return { status: JobStatus.Queued, progress }
  }

  if (succeeded === n) {
    return { status: JobStatus.Succeeded, progress: 100 }
  }
  if (failed === n) {
    return { status: JobStatus.Failed, progress }
  }
  return { status: JobStatus.Partial, progress }
}
