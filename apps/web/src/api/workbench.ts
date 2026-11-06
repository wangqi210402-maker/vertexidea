import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type MarkNotificationsReadResult,
  type WorkbenchSummary,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchWorkbenchSummary(token: string): Promise<WorkbenchSummary> {
  return apiFetch<WorkbenchSummary>(ApiPath.workbenchSummary, {
    method: 'GET',
    token,
  })
}

export function markAllNotificationsRead(
  token: string,
  idempotencyKey: string,
): Promise<MarkNotificationsReadResult> {
  return apiFetch<MarkNotificationsReadResult>(ApiPath.notificationsReadAll, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ all: true }),
  })
}
