import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminSmsSettings,
  type UpdateAdminSmsSettings,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminSms(token: string): Promise<AdminSmsSettings> {
  return apiFetch<AdminSmsSettings>(ApiPath.adminSms, {
    method: 'GET',
    token,
  })
}

export function saveAdminSms(
  token: string,
  body: UpdateAdminSmsSettings,
  idempotencyKey: string,
): Promise<AdminSmsSettings> {
  return apiFetch<AdminSmsSettings>(ApiPath.adminSms, {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
