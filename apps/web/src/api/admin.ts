import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminAdjustPointsRequest,
  type AdminAssignPhoneRequest,
  type AdminAssignPhoneResult,
  type AdminAdjustPointsResult,
  type AdminJobDetail,
  type AdminJobRow,
  type AdminOverview,
  type AdminSystemStatus,
  type AdminResetPasswordRequest,
  type AdminResetPasswordResult,
  type AdminTemplateRow,
  type AdminUserRow,
  type AdminUserStatusRequest,
  type AdminUserStatusResult,
  type ModerateTemplateRequest,
  type ModerateTemplateResult,
  type Page,
  type PointsLedgerEntry,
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
  opts: { q?: string; page?: number; pageSize?: number } = {},
): Promise<Page<AdminJobRow>> {
  return apiFetch<Page<AdminJobRow>>(
    withQuery(ApiPath.adminJobs, opts.q, opts.page, opts.pageSize),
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
  opts: { page?: number; pageSize?: number } = {},
): Promise<Page<PointsLedgerEntry>> {
  return apiFetch<Page<PointsLedgerEntry>>(
    withQuery(ApiPath.adminLedger, undefined, opts.page, opts.pageSize),
    { method: 'GET', token },
  )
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
