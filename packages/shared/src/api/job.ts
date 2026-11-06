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
  url?: string
  mimeType?: string
  width?: number
  height?: number
  durationMs?: number
  meta?: Record<string, unknown>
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
