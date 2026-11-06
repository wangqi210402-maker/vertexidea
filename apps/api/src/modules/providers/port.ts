import type { JobOutput } from '@vertexidea/shared'

/** Product-facing progress events — never leak vendor details. */
export type ProviderProgressEvent = {
  type: 'progress' | 'chunk' | 'done' | 'error'
  progress?: number
  message?: string
  outputs?: JobOutput[]
  errorMessage?: string
}

export type ProviderExecuteContext = {
  jobId: string
  orgId: string
  projectId: string
  userId: string
  module: string
  feature: string
  input: unknown
  costPoints: number
  /** Soft routing hint — may be null. */
  providerKey?: string | null
  onEvent: (event: ProviderProgressEvent) => Promise<void> | void
  signal?: AbortSignal
}

export type ProviderOutput = JobOutput & {
  /** Internal object storage key — not part of public wire DTO. */
  objectKey?: string
  bucket?: string
}

export type ProviderExecuteResult = {
  outputs: ProviderOutput[]
  providerRef?: string
}

/**
 * Channel-compatible boundary. Job/HTTP must depend only on this port.
 * Real multi-upstream routing is a follow-on project.
 */
export interface ProviderPort {
  readonly key: string
  health(): Promise<{ ok: boolean; detail?: string }>
  execute(ctx: ProviderExecuteContext): Promise<ProviderExecuteResult>
  cancel?(jobId: string): Promise<void>
}

export type ProviderRegistry = {
  get(key?: string | null): ProviderPort
  list(): ProviderPort[]
}
