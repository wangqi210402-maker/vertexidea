import { ApiPath, CONTENT_TYPE_JSON } from '@vertexidea/shared'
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
