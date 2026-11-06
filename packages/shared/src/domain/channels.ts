/** Upstream channel ids — product catalog, not vendor SDK names in UI. */
export type ChannelId = 'apimart' | 'qixing' | 'deepseek'

export type ModelModality = 'text' | 'image' | 'video' | 'audio'

export type BillUnit = 'per_call'

/** Admin-facing channel config — never includes secret plaintext. */
export type AdminChannel = {
  id: ChannelId
  title: string
  enabled: boolean
  baseUrl: string
  secretConfigured: boolean
  settings: Record<string, unknown>
  /** Bound egress proxy profile; null = direct. */
  proxyId: string | null
  proxyTitle: string | null
  /** Ops hint: channel host requires overseas egress (e.g. APIMart). */
  requiresOverseasNetwork: boolean
  /** Short Chinese note for admin UI when network is special. */
  networkHint: string | null
  updatedAt: string
}

export type UpdateChannelRequest = {
  title?: string
  enabled?: boolean
  baseUrl?: string
  /** Write-only; omit to keep existing secret. Empty string clears. */
  secret?: string
  settings?: Record<string, unknown>
  /** Set to proxy id, or null to clear (direct). Omit = leave unchanged. */
  proxyId?: string | null
}

export type AdminChannelModel = {
  id: string
  channelId: ChannelId
  modality: ModelModality
  modelKey: string
  label: string
  enabled: boolean
  capabilities: Record<string, unknown>
  sort: number
  pricePoints: number
  billUnit: BillUnit
}

export type UpdateChannelModelRequest = {
  label?: string
  enabled?: boolean
  sort?: number
  capabilities?: Record<string, unknown>
}

export type UpsertModelPriceRequest = {
  points: number
  note?: string | null
}

export type ChannelHealthResult = {
  ok: boolean
  detail?: string
  checkedAt: string
}

/**
 * Product-facing catalog row — only returned when routable
 * (channel enabled + secret configured + model enabled).
 */
export type CatalogModel = {
  id: string
  channelId: ChannelId
  channelTitle: string
  modality: ModelModality
  modelKey: string
  label: string
  capabilities: Record<string, unknown>
  sort: number
  pricePoints: number
  billUnit: BillUnit
}
