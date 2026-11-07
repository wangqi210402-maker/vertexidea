import type {
  AdminModelDebugRequest,
  AdminModelDebugRequestByModality,
  AdminModelDebugResult,
  CatalogModel,
  ModelModality,
} from '@vertexidea/shared'

/** Catalog slice for the active modality — loaded from GET /api/v0/catalog/models. */
export type CatalogByModalityState = {
  models: CatalogModel[]
  modelId: string
  selected: CatalogModel | null
  loading: boolean
  error: string | null
  setModelId: (id: string) => void
  reload: () => Promise<void>
}

/** Shared POST /admin/models/:modelId/debug caller — no client-side authority. */
export type ModelDebugCallState = {
  busy: boolean
  error: string | null
  result: AdminModelDebugResult | null
  /**
   * Fire a debug call. Pass `modelId` from the panel’s selected catalog row.
   * Returns the result on success, or `null` when the call failed (error set).
   */
  run: (
    modelId: string,
    body?: AdminModelDebugRequest,
  ) => Promise<AdminModelDebugResult | null>
  /** Clear result + call error (e.g. on modality switch). */
  clear: () => void
}

/**
 * Base props every modality panel receives from DebugWorkbench.
 * Sibling agents replace stub bodies without changing this shape.
 */
export type DebugPanelBaseProps = {
  modality: ModelModality
  catalog: CatalogByModalityState
  call: ModelDebugCallState
}

export type TextChatDebugPanelProps = DebugPanelBaseProps

export type ImageGenDebugPanelProps = DebugPanelBaseProps

export type VideoGenDebugPanelProps = DebugPanelBaseProps

export type AudioGenDebugPanelProps = DebugPanelBaseProps

/** Shell — model picker over the active modality catalog. */
export type ModelPickerProps = {
  catalog: CatalogByModalityState
  disabled?: boolean
  /** Override empty-catalog copy (e.g. audio → video generateAudio redirect). */
  emptyHint?: string
}

/** Shell — primary run control (panels may also call `call.run` directly). */
export type RunControllerProps = {
  busy: boolean
  disabled?: boolean
  label?: string
  busyLabel?: string
  onRun: () => void
}

/** Shell — ops facts for the latest debug result (always visible region). */
export type DebugResultPaneProps = {
  result: AdminModelDebugResult | null
  /** When true, avoid green “success” chrome for JSON-only media replies. */
  modality: ModelModality
  emptyHint?: string
}

export type DebugRunHistoryEntry = {
  id: string
  at: number
  modality: ModelModality
  modelLabel: string
  result: AdminModelDebugResult
}

/** Shell — recent debug runs for the session (ops log). */
export type DebugRunHistoryProps = {
  entries: DebugRunHistoryEntry[]
  activeId?: string | null
  onSelect?: (entry: DebugRunHistoryEntry) => void
}

export type {
  AdminModelDebugRequest,
  AdminModelDebugRequestByModality,
  AdminModelDebugResult,
  CatalogModel,
  ModelModality,
}
