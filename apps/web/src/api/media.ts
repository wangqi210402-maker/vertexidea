import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type TrimMediaRequest,
  type TrimMediaResult,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export type MediaSignGetItem = {
  objectKey: string
  url: string
  thumbUrl: string | null
}

/** Re-sign object keys; prefers `.thumb.webp` when the sibling exists. */
export function signMediaGets(
  token: string,
  objectKeys: string[],
): Promise<{ items: MediaSignGetItem[] }> {
  return apiFetch<{ items: MediaSignGetItem[] }>(ApiPath.mediaSignGets, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ objectKeys }),
  })
}

export function trimMedia(
  token: string,
  body: TrimMediaRequest,
  idempotencyKey: string,
): Promise<TrimMediaResult> {
  return apiFetch<TrimMediaResult>(ApiPath.mediaTrim, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
