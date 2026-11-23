/** Preferred image download format for job exports. */
export const EXPORT_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const
export type ExportImageFormat = (typeof EXPORT_IMAGE_FORMATS)[number]

export function isExportImageFormat(value: unknown): value is ExportImageFormat {
  return (
    typeof value === 'string' &&
    (EXPORT_IMAGE_FORMATS as readonly string[]).includes(value)
  )
}

/** Imagegen features that can occupy a shortcut slot. Order matches the product catalog. */
export const IMAGEGEN_SHORTCUT_FEATURE_IDS = [
  'one-to-one-replace',
  'product-set',
  'creative',
  'bg-replace',
  'buyer-show',
  'white-bg',
] as const

export type ImagegenShortcutFeatureId =
  (typeof IMAGEGEN_SHORTCUT_FEATURE_IDS)[number]

export const IMAGEGEN_SHORTCUT_SLOT_COUNT = 4

/** First four catalog features. Slot 5 is always「更多功能」and is not stored. */
export const DEFAULT_IMAGEGEN_SHORTCUTS = [
  'one-to-one-replace',
  'product-set',
  'creative',
  'bg-replace',
] as const satisfies readonly ImagegenShortcutFeatureId[]

export function isImagegenShortcutFeatureId(
  value: unknown,
): value is ImagegenShortcutFeatureId {
  return (
    typeof value === 'string' &&
    (IMAGEGEN_SHORTCUT_FEATURE_IDS as readonly string[]).includes(value)
  )
}

/** Exactly four distinct known features, or null. Does not substitute defaults. */
export function parseImagegenShortcutIds(
  value: unknown,
): ImagegenShortcutFeatureId[] | null {
  if (!Array.isArray(value) || value.length !== IMAGEGEN_SHORTCUT_SLOT_COUNT) {
    return null
  }
  const ids: ImagegenShortcutFeatureId[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (!isImagegenShortcutFeatureId(item) || seen.has(item)) return null
    seen.add(item)
    ids.push(item)
  }
  return ids
}

export function normalizeImagegenShortcutIds(
  value: unknown,
): ImagegenShortcutFeatureId[] {
  return parseImagegenShortcutIds(value) ?? [...DEFAULT_IMAGEGEN_SHORTCUTS]
}

/** DB text column stores a JSON array. Null, blank, and invalid values use the default. */
export function imagegenShortcutsFromStored(
  raw: unknown,
): ImagegenShortcutFeatureId[] {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return [...DEFAULT_IMAGEGEN_SHORTCUTS]
    try {
      return normalizeImagegenShortcutIds(JSON.parse(trimmed) as unknown)
    } catch {
      return [...DEFAULT_IMAGEGEN_SHORTCUTS]
    }
  }
  return normalizeImagegenShortcutIds(raw)
}

export function imagegenShortcutsToStored(
  ids: readonly ImagegenShortcutFeatureId[],
): string {
  return JSON.stringify(ids)
}

/** Sidebar entry for 生图. Call only when the account's saved slots are known. */
export function imagegenModuleEntryPath(
  shortcutIds: readonly string[] | undefined,
): string {
  const first = normalizeImagegenShortcutIds(shortcutIds)[0]
  return `/imagegen/${first}`
}

/**
 * Slot 1 shows a feature chosen from「更多」only while that feature is still open
 * and is not one of the saved four.
 */
export function resolveVisibleShortcuts(
  pins: readonly ImagegenShortcutFeatureId[],
  ephemeral: ImagegenShortcutFeatureId | null,
  featureKey: string,
): ImagegenShortcutFeatureId[] {
  const saved = normalizeImagegenShortcutIds(pins)
  if (
    ephemeral &&
    featureKey === ephemeral &&
    !saved.includes(ephemeral)
  ) {
    return [ephemeral, saved[1]!, saved[2]!, saved[3]!]
  }
  return saved
}

export function shouldClearEphemeral(
  pins: readonly ImagegenShortcutFeatureId[],
  featureKey: string,
  ephemeral: ImagegenShortcutFeatureId | null,
): boolean {
  if (!ephemeral) return false
  if (normalizeImagegenShortcutIds(pins).includes(ephemeral)) return true
  return featureKey !== ephemeral
}

/** Pinned features only highlight their slot. Others temporarily occupy slot 1. */
export function ephemeralAfterSelect(
  pins: readonly ImagegenShortcutFeatureId[],
  selected: ImagegenShortcutFeatureId,
): ImagegenShortcutFeatureId | null {
  return normalizeImagegenShortcutIds(pins).includes(selected) ? null : selected
}

/** Public user profile — no password hashes, API keys, or secrets. */
export type Me = {
  id: string
  displayName: string
  /** Bound login email. Empty when the account has not linked one. */
  email?: string | null
  avatarUrl?: string | null
  /** Masked phone for display, e.g. `138****5678`. Never full secret. */
  phoneMasked?: string | null
  phoneBound: boolean
  role: 'user' | 'admin' | 'operator' | 'agent'
  /** Integer points balance; server authority only. */
  pointsBalance: number
  /** Plan display name, e.g. 年度企业版. */
  planName: string
  /** Plan expiry as ISO date or datetime. */
  planExpiresAt: string
  /** Max concurrent image jobs. */
  concurrencyImage: number
  /** Max concurrent video jobs. */
  concurrencyVideo: number
  /** Preferred image export format for downloads (default jpg). */
  exportImageFormat: ExportImageFormat
  /** Four imagegen shortcut feature ids, in display order. */
  imagegenShortcutIds: ImagegenShortcutFeatureId[]
  createdAt: string
}

export type PointsLedgerEntry = {
  id: string
  /** Positive credit / negative debit; integer points. */
  delta: number
  balanceAfter: number
  /** 项目名称 — product / feature the user paid for (e.g. 顶点替换 / 创意生图). */
  reason: string
  /** 扣费类目 — product line / module family (e.g. 顶点创想 / 生图 / 视频生成). */
  category: string
  jobId?: string | null
  createdAt: string
}

/** Ledger list filter — credit = delta>0, debit = delta<0. */
export type PointsLedgerKind = 'all' | 'credit' | 'debit'

export type PointsLedgerQuery = {
  page?: number
  pageSize?: number
  kind?: PointsLedgerKind
  /** Omit or 0 = all time; otherwise last N calendar days. */
  rangeDays?: number
}

/** Public profile patch — no role / points / email authority from client. */
export type UpdateMeRequest = {
  displayName?: string
  avatarUrl?: string | null
  exportImageFormat?: ExportImageFormat
  /** Replace the four saved imagegen shortcuts. Invalid lists are rejected. */
  imagegenShortcutIds?: ImagegenShortcutFeatureId[]
}

export type ChangePasswordRequest = {
  currentPassword: string
  newPassword: string
}

export type BindPhoneRequest = {
  phone: string
  /** SMS code for the new number. Server validates and consumes it. */
  code: string
}

export type UpdateMeResult = Me

export type ChangePasswordResult = { ok: true }

export type BindPhoneResult = Me

export type VerifyCurrentEmailRequest = {
  code: string
}

export type VerifyCurrentEmailResult = {
  ok: true
}

export type SendNewEmailCodeRequest = {
  email: string
}

export type BindEmailRequest = {
  email: string
  code: string
}

export type BindEmailResult = Me
