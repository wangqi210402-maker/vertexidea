import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminPaySettings,
  type UpdateAdminPaySettings,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminPay(token: string): Promise<AdminPaySettings> {
  return apiFetch<AdminPaySettings>(ApiPath.adminPay, {
    method: 'GET',
    token,
  })
}

export function saveAdminPay(
  token: string,
  body: UpdateAdminPaySettings,
  idempotencyKey: string,
): Promise<AdminPaySettings> {
  return apiFetch<AdminPaySettings>(ApiPath.adminPay, {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
