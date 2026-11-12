import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AssetKind,
  type PresignUploadResponse,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export type UploadProgress = {
  loaded: number
  total: number
  percent: number
}

function normalizeContentType(raw: string | undefined | null): string {
  const t =
    String(raw ?? '')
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
      if (!/volces\.com/i.test(u.hostname)) return true
    }
    return false
  } catch {
    return true
  }
}

const GLOBAL_UPLOAD_SLOTS = 3
let activeUploadSlots = 0
const uploadSlotWaiters: Array<() => void> = []

async function withUploadSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeUploadSlots >= GLOBAL_UPLOAD_SLOTS) {
    await new Promise<void>((resolve) => {
      uploadSlotWaiters.push(resolve)
    })
  }
  activeUploadSlots += 1
  try {
    return await fn()
  } finally {
    activeUploadSlots -= 1
    const next = uploadSlotWaiters.shift()
    if (next) next()
  }
}

async function xhrPut(
  url: string,
  file: Blob,
  headers: Record<string, string>,
  opts: {
    onProgress?: (p: UploadProgress) => void
    timeoutMs?: number
  } = {},
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    if (opts.timeoutMs) xhr.timeout = opts.timeoutMs
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v)
    }
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable || !opts.onProgress) return
      const percent = Math.min(100, Math.round((ev.loaded / ev.total) * 100))
      opts.onProgress({ loaded: ev.loaded, total: ev.total, percent })
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        opts.onProgress?.({
          loaded: file.size,
          total: file.size,
          percent: 100,
        })
        resolve()
      } else reject(new Error(`upload failed HTTP ${xhr.status}`))
    }
    xhr.onerror = () => reject(new Error('upload network error'))
    xhr.ontimeout = () => reject(new Error('upload timeout'))
    xhr.send(file)
  })
}

/**
 * Direct-to-TOS upload with byte progress.
 * Falls back to same-origin `/api/v0/uploads/put` on CORS/network failure.
 */
export async function uploadFileWithProgress(
  token: string,
  file: File,
  kind: AssetKind = 'image',
  opts: {
    onProgress?: (p: UploadProgress) => void
    /** Tenant image-set object key segments (see PresignUploadRequest). */
    imageSetId?: string
    sceneId?: string
    libraryModelId?: string
    librarySlotId?: string
    libraryGarmentId?: string
    libraryMediaId?: string
    librarySceneId?: string
    /** Client-chosen logical key (e.g. sibling `.thumb.webp`). */
    objectKey?: string
  } = {},
): Promise<{ key: string; contentType: string; sizeBytes: number }> {
  const contentType = normalizeContentType(file.type)
  if (file.size <= 0) throw new Error('文件不能为空')

  return withUploadSlot(async () => {
    opts.onProgress?.({ loaded: 0, total: file.size, percent: 0 })
    const body: Record<string, unknown> = {
      kind,
      contentType,
      contentLength: file.size,
      fileName: file.name,
    }
    if (opts.objectKey?.trim()) {
      body.objectKey = opts.objectKey.trim()
    } else if (opts.imageSetId && opts.sceneId) {
      body.imageSetId = opts.imageSetId
      body.sceneId = opts.sceneId
    } else if (opts.libraryModelId && opts.librarySlotId) {
      body.libraryModelId = opts.libraryModelId
      body.librarySlotId = opts.librarySlotId
    } else if (opts.libraryGarmentId && opts.libraryMediaId) {
      body.libraryGarmentId = opts.libraryGarmentId
      body.libraryMediaId = opts.libraryMediaId
    } else if (opts.librarySceneId && opts.libraryMediaId) {
      body.librarySceneId = opts.librarySceneId
      body.libraryMediaId = opts.libraryMediaId
    }
    const presign = await apiFetch<PresignUploadResponse>(ApiPath.uploadsPresign, {
      method: 'POST',
      token,
      headers: { 'Content-Type': CONTENT_TYPE_JSON },
      body: JSON.stringify(body),
    })

    const headers = { ...presign.headers, 'Content-Type': contentType }

    if (shouldUseProxyOnly(presign.putUrl)) {
      await putViaProxy(token, presign.key, file, contentType, opts.onProgress)
      return { key: presign.key, contentType, sizeBytes: file.size }
    }

    try {
      await xhrPut(presign.putUrl, file, headers, { onProgress: opts.onProgress })
    } catch {
      forceSameOriginProxy = true
      await putViaProxy(token, presign.key, file, contentType, opts.onProgress)
    }

    return { key: presign.key, contentType, sizeBytes: file.size }
  })
}

/** @deprecated prefer uploadFileWithProgress when toast progress is needed. */
export async function uploadFileDirect(
  token: string,
  file: File,
  kind: AssetKind = 'image',
): Promise<{ key: string; contentType: string; sizeBytes: number }> {
  return uploadFileWithProgress(token, file, kind)
}

async function putViaProxy(
  token: string,
  key: string,
  file: Blob,
  contentType: string,
  onProgress?: (p: UploadProgress) => void,
): Promise<void> {
  const url = `${ApiPath.uploadsPut}?key=${encodeURIComponent(key)}`
  await xhrPut(
    url,
    file,
    {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
    },
    { onProgress },
  )
}
