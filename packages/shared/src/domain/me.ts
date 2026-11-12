/** Preferred image download format for job exports. */
export const EXPORT_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const
export type ExportImageFormat = (typeof EXPORT_IMAGE_FORMATS)[number]

export function isExportImageFormat(value: unknown): value is ExportImageFormat {
  return (
    typeof value === 'string' &&
    (EXPORT_IMAGE_FORMATS as readonly string[]).includes(value)
  )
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
  role: 'user' | 'admin' | 'operator'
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
