import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminAdjustPointsRequest,
  type AdminAssignPhoneRequest,
  type AdminAssignPhoneResult,
  type AdminAdjustPointsResult,
  type AdminJobDetail,
  type AdminJobRow,
  type AdminLedgerEntry,
  type AdminLedgerFlow,
  type AdminOverview,
  type AdminSystemStatus,
  type AdminResetPasswordRequest,
  type AdminResetPasswordResult,
  type AdminTemplateRow,
  type AdminUserRow,
  type AdminUserStatusRequest,
  type AdminUserStatusResult,
  type InviteLedgerPage,
  type ReferralSettings,
  type UpdateReferralSettingsRequest,
  type UpdateUserReferralRateRequest,
  type ModerateTemplateRequest,
  type ModerateTemplateResult,
  type Page,
} from '@vertexidea/shared'
import { apiFetch } from './client'

function withQuery(path: string, q?: string, page?: number, pageSize?: number) {
  const search = new URLSearchParams()
  if (q) search.set('q', q)
  if (page) search.set('page', String(page))
  if (pageSize) search.set('pageSize', String(pageSize))
  const qs = search.toString()
  return `${path}${qs ? `?${qs}` : ''}`
}

export function fetchAdminOverview(token: string): Promise<AdminOverview> {
  return apiFetch<AdminOverview>(ApiPath.adminOverview, {
    method: 'GET',
    token,
  })
}

export function fetchAdminSystemStatus(
  token: string,
): Promise<AdminSystemStatus> {
  return apiFetch<AdminSystemStatus>(ApiPath.adminSystemStatus, {
    method: 'GET',
    token,
  })
}

export function fetchAdminUsers(
  token: string,
  opts: { q?: string; page?: number; pageSize?: number } = {},
): Promise<Page<AdminUserRow>> {
  return apiFetch<Page<AdminUserRow>>(
    withQuery(ApiPath.adminUsers, opts.q, opts.page, opts.pageSize),
    { method: 'GET', token },
  )
}

export function patchAdminUserStatus(
  token: string,
  id: string,
  body: AdminUserStatusRequest,
  idempotencyKey: string,
): Promise<AdminUserStatusResult> {
  return apiFetch<AdminUserStatusResult>(ApiPath.adminUserStatus(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function resetAdminUserPassword(
  token: string,
  id: string,
  body: AdminResetPasswordRequest,
  idempotencyKey: string,
): Promise<AdminResetPasswordResult> {
  return apiFetch<AdminResetPasswordResult>(ApiPath.adminUserPassword(id), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function assignAdminUserPhone(
  token: string,
  id: string,
  body: AdminAssignPhoneRequest,
  idempotencyKey: string,
): Promise<AdminAssignPhoneResult> {
  return apiFetch<AdminAssignPhoneResult>(ApiPath.adminUserPhone(id), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function adjustAdminUserPoints(
  token: string,
  id: string,
  body: AdminAdjustPointsRequest,
  idempotencyKey: string,
): Promise<AdminAdjustPointsResult> {
  return apiFetch<AdminAdjustPointsResult>(ApiPath.adminUserPoints(id), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchAdminJobs(
  token: string,
  opts: {
    q?: string
    page?: number
    pageSize?: number
    from?: string
    to?: string
    status?: string
    module?: string
  } = {},
): Promise<Page<AdminJobRow>> {
  const search = new URLSearchParams()
  const q = opts.q?.trim()
  if (q) search.set('q', q)
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  if (opts.from) search.set('from', opts.from)
  if (opts.to) search.set('to', opts.to)
  if (opts.status) search.set('status', opts.status)
  if (opts.module) search.set('module', opts.module)
  const qs = search.toString()
  return apiFetch<Page<AdminJobRow>>(
    `${ApiPath.adminJobs}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}

export function fetchAdminJobDetail(
  token: string,
  jobId: string,
): Promise<AdminJobDetail> {
  return apiFetch<AdminJobDetail>(ApiPath.adminJobDetail(jobId), {
    method: 'GET',
    token,
  })
}

export function fetchAdminLedger(
  token: string,
  opts: {
    page?: number
    pageSize?: number
    from?: string
    to?: string
    user?: string
    userId?: string
    flow?: AdminLedgerFlow
    project?: string
    item?: string
  } = {},
): Promise<Page<AdminLedgerEntry>> {
  const search = new URLSearchParams()
  if (opts.page) search.set('page', String(opts.page))
  if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
  if (opts.from) search.set('from', opts.from)
  if (opts.to) search.set('to', opts.to)
  const user = opts.user?.trim()
  if (user) search.set('user', user)
  const userId = opts.userId?.trim()
  if (userId) search.set('userId', userId)
  if (opts.flow) search.set('flow', opts.flow)
  if (opts.project) search.set('project', opts.project)
  if (opts.item) search.set('item', opts.item)
  const qs = search.toString()
  return apiFetch<Page<AdminLedgerEntry>>(
    `${ApiPath.adminLedger}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}

/** Every row matching the admin ledger filters, for Excel export. */
export async function fetchAllAdminLedger(
  token: string,
  opts: {
    from?: string
    to?: string
    user?: string
    flow?: AdminLedgerFlow
    project?: string
    item?: string
  } = {},
): Promise<AdminLedgerEntry[]> {
  const pageSize = 2000
  const items: AdminLedgerEntry[] = []
  let total = 0
  for (let page = 1; page <= 50; page += 1) {
    const next = await fetchAdminLedger(token, { ...opts, page, pageSize })
    total = next.total
    items.push(...next.items)
    if (next.items.length === 0 || items.length >= total) break
  }
  return items
}

export function fetchAdminTemplates(
  token: string,
  opts: { page?: number; pageSize?: number } = {},
): Promise<Page<AdminTemplateRow>> {
  return apiFetch<Page<AdminTemplateRow>>(
    withQuery(ApiPath.adminTemplates, undefined, opts.page, opts.pageSize),
    { method: 'GET', token },
  )
}

export function fetchAdminReferralSettings(
  token: string,
): Promise<ReferralSettings> {
  return apiFetch<ReferralSettings>(ApiPath.adminReferralSettings, {
    method: 'GET',
    token,
  })
}

export function patchAdminReferralSettings(
  token: string,
  body: UpdateReferralSettingsRequest,
  idempotencyKey: string,
): Promise<ReferralSettings> {
  return apiFetch<ReferralSettings>(ApiPath.adminReferralSettings, {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function patchAdminUserReferralRate(
  token: string,
  id: string,
  body: UpdateUserReferralRateRequest,
  idempotencyKey: string,
): Promise<AdminUserRow> {
  return apiFetch<AdminUserRow>(ApiPath.adminUserReferralRate(id), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchAdminInviteLedger(
  token: string,
  id: string,
  page = 1,
): Promise<InviteLedgerPage> {
  const search = new URLSearchParams()
  search.set('page', String(page))
  return apiFetch<InviteLedgerPage>(
    `${ApiPath.adminUserInviteLedger(id)}?${search.toString()}`,
    { method: 'GET', token },
  )
}

export function moderateTemplate(
  token: string,
  id: string,
  body: ModerateTemplateRequest,
  idempotencyKey: string,
): Promise<ModerateTemplateResult> {
  return apiFetch<ModerateTemplateResult>(ApiPath.adminTemplateModerate(id), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
