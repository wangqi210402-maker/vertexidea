import type { Job } from '../api/job.js'
import type { Me, PointsLedgerEntry } from './me.js'
import type { Template } from './templates.js'

export type AdminUserRow = Me & {
  /** Mock-only account status for oversight UI. */
  status: 'active' | 'suspended'
}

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
