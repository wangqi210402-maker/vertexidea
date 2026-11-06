import type { Job } from '../api/job.js'
import type { Me, PointsLedgerEntry } from './me.js'
import type { Template } from './templates.js'

export type AdminUserRow = Me & {
  /** Mock-only account status for oversight UI. */
  status: 'active' | 'suspended'
}

export type AdminUserStatusRequest = {
  status: 'active' | 'suspended'
}

export type AdminUserStatusResult = AdminUserRow

export type AdminResetPasswordRequest = {
  newPassword: string
}

export type AdminResetPasswordResult = { ok: true }

export type AdminAdjustPointsRequest = {
  /** Integer delta; positive credits, negative debits. */
  delta: number
  reason: string
}

export type AdminAdjustPointsResult = AdminUserRow

export type AdminTemplateRow = Template & {
  moderation: 'pending' | 'approved' | 'rejected'
}

export type ModerateTemplateRequest = {
  action: 'approve' | 'reject'
  note?: string
}

export type ModerateTemplateResult = AdminTemplateRow

export type AdminOverview = {
  userCount: number
  activeJobCount: number
  pendingTemplateCount: number
  ledgerEntryCount: number
}

export type { Job, PointsLedgerEntry }
