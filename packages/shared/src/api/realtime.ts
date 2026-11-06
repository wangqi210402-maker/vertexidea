/**
 * User-facing realtime (SSE) event contracts.
 * Product semantics only — no provider, channel, or transport vendor names.
 * Public DTOs must never carry secrets or provider keys.
 */

export const RealtimeEventType = {
  JobProgress: 'job.progress',
  JobSucceeded: 'job.succeeded',
  JobFailed: 'job.failed',
  JobChunk: 'job.chunk',
  Heartbeat: 'heartbeat',
} as const

export type RealtimeEventType =
  (typeof RealtimeEventType)[keyof typeof RealtimeEventType]

export const REALTIME_EVENT_TYPES: readonly RealtimeEventType[] = [
  RealtimeEventType.JobProgress,
  RealtimeEventType.JobSucceeded,
  RealtimeEventType.JobFailed,
  RealtimeEventType.JobChunk,
  RealtimeEventType.Heartbeat,
] as const

export function isRealtimeEventType(value: string): value is RealtimeEventType {
  return (REALTIME_EVENT_TYPES as readonly string[]).includes(value)
}

/**
 * Common SSE event envelope. `data:` lines carry JSON of this shape.
 * `seq` is monotonic within the stream; `ts` is ISO-8601 from the server.
 */
export type RealtimeEventEnvelope<TPayload = unknown> = {
  type: RealtimeEventType
  jobId?: string
  projectId?: string
  seq: number
  ts: string
  payload: TPayload
}

/** Authoritative 0..100 progress for a running job. */
export type JobProgressPayload = {
  progress: number
}

/** Terminal success signal; client may refetch full Job via GET /jobs/{id}. */
export type JobSucceededPayload = {
  /** Optional output ids when already available. */
  outputIds?: string[]
}

/** Terminal failure signal. */
export type JobFailedPayload = {
  errorMessage: string
}

/** Incremental result chunk (e.g. partial output) for a job. */
export type JobChunkPayload = {
  index: number
  data: unknown
}

/** Keep-alive; no product payload. */
export type HeartbeatPayload = Record<string, never>

export type JobProgressEvent = RealtimeEventEnvelope<JobProgressPayload> & {
  type: typeof RealtimeEventType.JobProgress
  jobId: string
}

export type JobSucceededEvent = RealtimeEventEnvelope<JobSucceededPayload> & {
  type: typeof RealtimeEventType.JobSucceeded
  jobId: string
}

export type JobFailedEvent = RealtimeEventEnvelope<JobFailedPayload> & {
  type: typeof RealtimeEventType.JobFailed
  jobId: string
}

export type JobChunkEvent = RealtimeEventEnvelope<JobChunkPayload> & {
  type: typeof RealtimeEventType.JobChunk
  jobId: string
}

export type HeartbeatEvent = RealtimeEventEnvelope<HeartbeatPayload> & {
  type: typeof RealtimeEventType.Heartbeat
}

/** Discriminated union of all user-facing realtime events. */
export type RealtimeEvent =
  | JobProgressEvent
  | JobSucceededEvent
  | JobFailedEvent
  | JobChunkEvent
  | HeartbeatEvent

/** Minimal structural check for a parsed SSE JSON payload. */
export function isRealtimeEventEnvelope(
  value: unknown,
): value is RealtimeEventEnvelope {
  if (value === null || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (typeof v.type !== 'string' || !isRealtimeEventType(v.type)) return false
  if (typeof v.seq !== 'number' || !Number.isFinite(v.seq)) return false
  if (typeof v.ts !== 'string') return false
  if (!('payload' in v)) return false
  if (v.jobId !== undefined && typeof v.jobId !== 'string') return false
  if (v.projectId !== undefined && typeof v.projectId !== 'string') return false
  return true
}
