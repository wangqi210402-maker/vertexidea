import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AssetKind,
  type PresignUploadResponse,
} from '@vertexidea/shared'
import { apiFetch } from './client'

function normalizeContentType(raw: string | undefined | null): string {
  const t = String(raw ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase() ?? ''
  if (!t || t === 'application/octet-stream') return 'image/jpeg'
  if (t === 'image/jpg' || t === 'image/pjpeg') return 'image/jpeg'
  return t
}

/** After first browser→TOS CORS/network failure, force same-origin PUT for the session. */
let forceSameOriginProxy = false

function shouldUseProxyOnly(putUrl: string): boolean {
  if (forceSameOriginProxy) return true
  try {
    const u = new URL(putUrl, window.location.origin)
    if (u.port === '9000') return true
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
      // MinIO / memory store — prefer API proxy (no CORS fight).
      if (!/volces\.com/i.test(u.hostname)) return true
    }
    return false
  } catch {
    return true
  }
}

async function xhrPut(
  url: string,
  file: Blob,
  headers: Record<string, string>,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error(`upload failed HTTP ${xhr.status}`))
    }
    xhr.onerror = () => reject(new Error('upload network error'))
    xhr.send(file)
  })
}

/**
 * Direct-to-TOS upload: API only mints a signed PUT URL; bytes go browser→TOS.
 * Falls back to same-origin `/api/v0/uploads/put` on CORS/network failure (upload only).
 */
export async function uploadFileDirect(
  token: string,
  file: File,
  kind: AssetKind = 'image',
): Promise<{ key: string; contentType: string; sizeBytes: number }> {
  const contentType = normalizeContentType(file.type)
  const presign = await apiFetch<PresignUploadResponse>(ApiPath.uploadsPresign, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({
      kind,
      contentType,
      contentLength: file.size,
      fileName: file.name,
    }),
  })

  const headers = { ...presign.headers, 'Content-Type': contentType }

  if (shouldUseProxyOnly(presign.putUrl)) {
    await putViaProxy(token, presign.key, file, contentType)
    return { key: presign.key, contentType, sizeBytes: file.size }
  }

  try {
    await xhrPut(presign.putUrl, file, headers)
  } catch {
    forceSameOriginProxy = true
    await putViaProxy(token, presign.key, file, contentType)
  }

  return { key: presign.key, contentType, sizeBytes: file.size }
}

async function putViaProxy(
  token: string,
  key: string,
  file: Blob,
  contentType: string,
): Promise<void> {
  const url = `${ApiPath.uploadsPut}?key=${encodeURIComponent(key)}`
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
    },
    body: file,
  })
  if (!res.ok) {
    let message = `upload proxy HTTP ${res.status}`
    try {
      const body = (await res.json()) as { error?: { message?: string } }
      if (body.error?.message) message = body.error.message
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }
}
