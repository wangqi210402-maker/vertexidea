/** Upstream channel ids — product catalog, not vendor SDK names in UI. */
export type ChannelId = 'apimart' | 'qixing' | 'deepseek'

export type ModelModality = 'text' | 'image' | 'video' | 'audio'

export type BillUnit = 'per_call' | 'per_image' | 'per_second'

/** One resolution's price. The token matches the capability table verbatim. */
export type ModelPriceTier = {
  resolution: string
  points: number
}

/** Admin-facing channel config — never includes secret plaintext. */
export type AdminChannel = {
  id: ChannelId
  title: string
  enabled: boolean
  baseUrl: string
  secretConfigured: boolean
  settings: Record<string, unknown>
  /** Outbound proxy for the channel origin. Null = direct. */
  proxyId: string | null
  proxyTitle: string | null
  /** Inbound proxy for result files. Null = direct. */
  inboundProxyId: string | null
  inboundProxyTitle: string | null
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
  /** Outbound proxy id, or null to clear (direct). Omit = leave unchanged. */
  proxyId?: string | null
  /** Inbound proxy id, or null to clear (direct). Omit = leave unchanged. */
  inboundProxyId?: string | null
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
  /** Per-call amount, or the default resolution's unit price. */
  pricePoints: number
  billUnit: BillUnit
  /** Priced resolutions. Empty when the model bills per call. */
  priceTiers: ModelPriceTier[]
  /** False until an operator saves a cost card. A saved zero is a real cost. */
  costSaved: boolean
  /** Per-call cost, or the default resolution's unit cost, in fen. */
  costFen: number
  /** Saved resolution costs. Empty when the model bills per call or nothing is saved. */
  costTiers: { resolution: string; fen: number }[]
}

export type UpdateChannelModelRequest = {
  label?: string
  enabled?: boolean
  sort?: number
  capabilities?: Record<string, unknown>
}

export type UpsertModelCostRequest = {
  /** Required when the model bills per call. Ignored for resolution tiers. Fen. */
  fen?: number
  /**
   * Required for image and video models that list resolutions.
   * Values are fen. Keys must match the capability table exactly.
   */
  tiers?: Record<string, number>
}

export type UpsertModelPriceRequest = {
  /** Required when the model bills per call. Ignored for resolution tiers. */
  points?: number
  /**
   * Required for image and video models that list resolutions.
   * Keys must match the capability table exactly.
   */
  tiers?: Record<string, number>
  note?: string | null
}

export type ChannelHealthResult = {
  ok: boolean
  detail?: string
  checkedAt: string
}

/** Chat roles accepted by admin model debug (OpenAI-style). */
export type AdminDebugChatRole = 'system' | 'user' | 'assistant'

/** One turn in a multi-turn admin debug conversation. */
export type AdminDebugChatMessage = {
  role: AdminDebugChatRole
  content: string
}

/** Shared optional overrides on every admin debug call. */
export type AdminModelDebugBaseFields = {
  /** Single-turn prompt; used when `messages` is absent/empty, and as media prompt. */
  prompt?: string
  /**
   * Client hint; server clamps.
   * Text/audio: default ~25s, max 60s.
   * Image: default/max 5 min (async poll).
   * Video: default/max 20 min (async poll).
   */
  timeoutMs?: number
}

/** Text modality fields — prefer `messages[]` over a lone prompt. */
export type AdminModelDebugTextFields = {
  /**
   * Multi-turn chat. When non-empty, server prefers these over `prompt`
   * for upstream chat messages; last user content may still seed media prompts.
   */
  messages?: AdminDebugChatMessage[]
}

/** Image modality fields. */
export type AdminModelDebugImageFields = {
  /** Preferred aspect ratio, e.g. `1:1`, `16:9`, `9:16`. */
  aspectRatio?: string
  /**
   * Alias of `aspectRatio` — kept for early panel drafts; server prefers `aspectRatio`.
   */
  aspect?: string
  /**
   * Upstream `size` — meaning depends on model `capabilities.sizeWire`:
   * aspect ratio (`1:1`), resolution tier (`2K`), or pixels (`1024x1024`).
   * Never invent a WxH list when the catalog row does not advertise `sizes`.
   */
  size?: string
  /** Resolution tier, e.g. `1K` / `2K` / `4K` (APIMart extension field). */
  resolution?: string
  /** Optional RNG seed when upstream supports it. */
  seed?: number
}

/** Video modality fields (audio capability stays on the same model row). */
export type AdminModelDebugVideoFields = {
  aspectRatio?: string
  aspect?: string
  /**
   * Upstream `size` when wire mode is `size_as_aspect` (APIMart: aspect enum).
   * Prefer resolving via `resolveVideoWireParams` from catalog capabilities.
   */
  size?: string
  /**
   * Resolution tier from video capabilities (e.g. `480p` / `720p` / `1080p`).
   * Never invent `4k` when the model does not advertise it.
   */
  resolution?: string
  /**
   * Duration in seconds (positive finite), or `-1` when the model allows
   * auto duration (`capabilities.durationAuto`).
   */
  duration?: number
  /**
   * Prefer audio generation when the model capability allows
   * (same model row — never a separate “audio” catalog id).
   */
  generateAudio?: boolean
}

/** Audio modality fields when the channel exposes voice/format knobs. */
export type AdminModelDebugAudioFields = {
  voice?: string
  /** Output container/codec hint, e.g. `mp3`, `wav`. */
  format?: string
  duration?: number
  generateAudio?: boolean
}

/**
 * Per-modality request shapes for panel builders.
 * Wire body stays a flat bag (`AdminModelDebugRequest`); modality comes from the model row.
 */
export type AdminModelDebugRequestByModality = {
  text: AdminModelDebugBaseFields & AdminModelDebugTextFields
  image: AdminModelDebugBaseFields & AdminModelDebugImageFields
  video: AdminModelDebugBaseFields & AdminModelDebugVideoFields
  audio: AdminModelDebugBaseFields & AdminModelDebugAudioFields
}

/**
 * Admin model debug — modality-discriminated field bag for a real minimal upstream call.
 * Server resolves modality from the model row; clients should only send fields for that modality.
 */
export type AdminModelDebugRequest = AdminModelDebugBaseFields &
  AdminModelDebugTextFields &
  AdminModelDebugImageFields &
  AdminModelDebugVideoFields &
  AdminModelDebugAudioFields

/** Admin model debug result — never includes secrets or full proxy URLs. */
export type AdminModelDebugResult = {
  ok: boolean
  latencyMs: number
  channelId: ChannelId
  modelKey: string
  modality: ModelModality
  summary: string
  /** Truncated upstream JSON/text for ops; no secrets. */
  responsePreview: string
  /** Extracted assistant reply for text multi-turn continuity. */
  assistantText?: string
  upstreamStatus?: number
  taskId?: string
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
  /** Per-call amount, or the default resolution's unit price. */
  pricePoints: number
  billUnit: BillUnit
  /** Priced resolutions. Empty when the model bills per call. */
  priceTiers: ModelPriceTier[]
}
