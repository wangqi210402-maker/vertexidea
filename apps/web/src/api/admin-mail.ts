import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminMailSettings,
  type AdminMailTestResult,
  type UpdateAdminMailSettings,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminMail(token: string): Promise<AdminMailSettings> {
  return apiFetch<AdminMailSettings>(ApiPath.adminMail, {
    method: 'GET',
    token,
  })
}

export function saveAdminMail(
  token: string,
  body: UpdateAdminMailSettings,
  idempotencyKey: string,
): Promise<AdminMailSettings> {
  return apiFetch<AdminMailSettings>(ApiPath.adminMail, {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendAdminMailTest(
  token: string,
  to: string,
  idempotencyKey: string,
): Promise<AdminMailTestResult> {
  return apiFetch<AdminMailTestResult>(ApiPath.adminMailTest, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ to }),
  })
}
