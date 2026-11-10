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
 * Phase A product paths: one Vertexidea job ⇒ one upstream generation.
 * Multi-output (`count>1`) stays server-gated until adapters honor `n`.
 * UI must never invent placeholder slots beyond this authority.
 */
export const JOB_MAX_OUTPUTS_PHASE_A = 1 as const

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
   */
  expectedOutputCount: number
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

function maxOutputsForModule(module: string): number {
  // videogen / effectgen are single-artifact pipelines today.
  if (module === 'videogen' || module === 'effectgen') return 1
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
  const requested = asPositiveInt(
    bag.expectedOutputCount ?? bag.count ?? bag.n,
    1,
  )
  const max = maxOutputsForModule(args.module)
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
