export type { ChannelId, ModelModality, BillUnit } from '@vertexidea/shared'
import type { InboundClient } from './egress/inbound.js'
import type { OutboundClient } from './egress/outbound.js'

export const CHANNEL_IDS = ['apimart', 'qixing', 'deepseek'] as const

export const MODALITIES = ['text', 'image', 'video', 'audio'] as const

export type SeedModel = {
  modelKey: string
  label: string
  modality: 'text' | 'image' | 'video' | 'audio'
  /**
   * Per-call points, or the per-second rate when the model lists video resolutions.
   * Image models copy this amount onto every resolution.
   */
  defaultPoints: number
  /** Optional per-resolution overrides for a new row. Missing keys use defaultPoints. */
  defaultTiers?: Record<string, number>
  capabilities?: Record<string, unknown>
  sort?: number
}

export type ChannelSeed = {
  id: 'apimart' | 'qixing' | 'deepseek'
  title: string
  baseUrl: string
  /** Merged into provider_channels.settings_json on seed (non-secret ops hints). */
  settings?: Record<string, unknown>
  models: SeedModel[]
}

export type ChannelRuntime = {
  enabled: boolean
  baseUrl: string
  apiKey: string | null
  /** Channel-origin HTTP. Proxy URL stays inside the client. */
  outbound: OutboundClient
  /** Result-file HTTP. Proxy URL stays inside the client. */
  inbound: InboundClient
}

export type ChannelRuntimeResolver = () => Promise<ChannelRuntime | null>
