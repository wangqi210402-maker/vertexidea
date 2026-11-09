import type { EffectgenJobInput, VideogenJobInput } from '@vertexidea/shared'
import type { ObjectStorePort } from '../../infra/object-store.js'
import type { ChannelService } from '../channels/catalog/channel-service.js'
import type {
  ProviderExecuteResult,
  ProviderProgressEvent,
} from '../providers/port.js'

/** Worker context for a generation pipeline execution. */
export type GenerationPipelineContext = {
  jobId: string
  orgId: string
  projectId: string
  userId: string
  module: string
  feature: string
  input: EffectgenJobInput | VideogenJobInput | Record<string, unknown>
  costPoints: number
  providerKey?: string | null
  onEvent: (event: ProviderProgressEvent) => Promise<void> | void
  signal?: AbortSignal
  objects: ObjectStorePort
  channels: ChannelService
}

export type GenerationPipeline = {
  readonly id: string
  readonly features: readonly string[]
  execute(ctx: GenerationPipelineContext): Promise<ProviderExecuteResult>
}

export type GenerationPipelineResult = ProviderExecuteResult
