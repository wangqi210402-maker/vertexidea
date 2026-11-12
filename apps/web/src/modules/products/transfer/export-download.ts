import JSZip from 'jszip'
import { ApiPath, type ExportImageFormat } from '@vertexidea/shared'
import { getSessionToken } from '../../../auth/session'
import { formatDate } from '../../../lib/datetime'
import { reencodeImageBlob } from '../../../lib/reencode-image'

export const EXPORT_CLIENT_ZIP_CONCURRENCY = 4
export const EXPORT_BATCH_MAX_ITEMS = 200

const FETCH_PROGRESS_CAP = 85
const PACK_PROGRESS_CAP = 98

export type ExportClientItem = {
  /** Tenant object key — preferred when set. */
  objectKey?: string | null
  /** Signed / public URL fallback (e.g. catalog product-set scenes). */
  url?: string | null
  filename: string
  folder?: string | null
  /** When set, browser re-encodes image bytes to this format before save. */
  imageFormat?: ExportImageFormat
}

export type ExportDownloadProgress = {
  phase: 'fetching' | 'packing' | 'saving'
  done: number
  total: number
  percent: number
}

export type ExportProgressCallback = (p: ExportDownloadProgress) => void

function sanitizeFilename(raw: string): string {
  const base = raw.replace(/[/\\?%*:|"<>]/g, '_').trim() || 'image.jpg'
  return base.slice(0, 120)
}

function sanitizeZipFolder(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  return raw
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '_')
    .slice(0, 80)
}

function uniqueZipPath(path: string, used: Set<string>): string {
  if (!used.has(path)) {
    used.add(path)
    return path
  }
  const dot = path.lastIndexOf('.')
  const stem = dot > 0 ? path.slice(0, dot) : path
  const ext = dot > 0 ? path.slice(dot) : ''
  let i = 2
  while (used.has(`${stem}-${i}${ext}`)) i += 1
  const next = `${stem}-${i}${ext}`
  used.add(next)
  return next
}

function uniqueFilenames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((name) => {
    const safe = sanitizeFilename(name)
    if (!used.has(safe)) {
      used.add(safe)
      return safe
    }
    const dot = safe.lastIndexOf('.')
    const stem = dot > 0 ? safe.slice(0, dot) : safe
    const ext = dot > 0 ? safe.slice(dot) : ''
    let i = 2
    while (used.has(`${stem}-${i}${ext}`)) i += 1
    const next = `${stem}-${i}${ext}`
    used.add(next)
    return next
  })
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

async function fetchExportBlob(
  token: string,
  input: { objectKey: string; filename: string },
): Promise<Blob> {
  const res = await fetch(ApiPath.exportsDownload, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      objectKey: input.objectKey,
      filename: input.filename,
    }),
  })
  if (!res.ok) {
    let message = `下载失败 (${res.status})`
    try {
      const body = (await res.json()) as { error?: { message?: string } }
      if (body.error?.message) message = body.error.message
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }
  return res.blob()
}

async function fetchUrlBlob(url: string): Promise<Blob> {
  let res: Response
  try {
    // Bypass HTTP cache: <img> loads often cache the same signed URL without
    // ACAO (no Vary: Origin on TOS). A later cors fetch then fails as
    // "Failed to fetch" until we force a network revalidate.
    res = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch {
    throw new Error(
      '下载失败：无法直连对象存储（检查 CSP connect-src 是否允许 https，以及 TOS CORS 是否放行当前 Origin）',
    )
  }
  if (!res.ok) throw new Error(`下载失败 (${res.status})`)
  return res.blob()
}

async function fetchItemBlob(
  token: string,
  item: ExportClientItem,
): Promise<Blob> {
  const objectKey = String(item.objectKey ?? '').trim()
  let blob: Blob
  if (objectKey) {
    blob = await fetchExportBlob(token, {
      objectKey,
      filename: sanitizeFilename(item.filename),
    })
  } else {
    const url = String(item.url ?? '').trim()
    if (!url) throw new Error('缺少可下载地址')
    // Signed TOS/CDN URLs — browser → bucket (requires bucket CORS).
    blob = await fetchUrlBlob(url)
  }
  if (item.imageFormat) {
    return reencodeImageBlob(blob, item.imageFormat)
  }
  return blob
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function run() {
    while (next < items.length) {
      const i = next
      next += 1
      results[i] = await worker(items[i]!, i)
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: n }, () => run()))
  return results
}

export async function downloadExportImage(
  token: string,
  input: ExportClientItem,
): Promise<void> {
  const filename = sanitizeFilename(input.filename)
  const blob = await fetchItemBlob(token, { ...input, filename })
  triggerBlobDownload(blob, filename)
}

export async function buildClientExportZip(input: {
  token: string
  items: ExportClientItem[]
  zipFilename?: string
  concurrency?: number
  onProgress?: ExportProgressCallback
}): Promise<{ blob: Blob; filename: string }> {
  const items = input.items.filter(Boolean)
  if (items.length === 0) throw new Error('请至少选择 1 张图片')
  if (items.length > EXPORT_BATCH_MAX_ITEMS) {
    throw new Error(`一次最多打包 ${EXPORT_BATCH_MAX_ITEMS} 张`)
  }
  const total = items.length
  const report = input.onProgress
  report?.({ phase: 'fetching', done: 0, total, percent: 0 })

  const prepared = items.map((item, i) => {
    const objectKey = String(item.objectKey ?? '').trim() || null
    const url = String(item.url ?? '').trim() || null
    if (!objectKey && !url) {
      throw new Error(`第 ${i + 1} 张缺少可下载地址，无法打包下载`)
    }
    return {
      objectKey,
      url,
      filename: sanitizeFilename(item.filename),
      folder: sanitizeZipFolder(item.folder),
    }
  })

  const filenames = uniqueFilenames(prepared.map((p) => p.filename))
  const usedPaths = new Set<string>()
  const entries = prepared.map((item, i) => {
    const name = filenames[i]!
    const path = item.folder ? `${item.folder}/${name}` : name
    return {
      objectKey: item.objectKey,
      url: item.url,
      filename: name,
      entry: uniqueZipPath(path, usedPaths),
    }
  })

  let fetched = 0
  const blobs = await mapPool(
    entries,
    input.concurrency ?? EXPORT_CLIENT_ZIP_CONCURRENCY,
    async (entry) => {
      const blob = await fetchItemBlob(input.token, {
        objectKey: entry.objectKey,
        url: entry.url,
        filename: entry.filename,
      })
      fetched += 1
      report?.({
        phase: 'fetching',
        done: fetched,
        total,
        percent: Math.round((fetched / total) * FETCH_PROGRESS_CAP),
      })
      return blob
    },
  )

  const zip = new JSZip()
  for (const [i, entry] of entries.entries()) {
    zip.file(entry.entry, blobs[i]!)
  }

  report?.({
    phase: 'packing',
    done: total,
    total,
    percent: FETCH_PROGRESS_CAP,
  })

  const body = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => {
      const packPct = Math.max(0, Math.min(100, Number(meta.percent) || 0))
      const percent = Math.round(
        FETCH_PROGRESS_CAP +
          (packPct / 100) * (PACK_PROGRESS_CAP - FETCH_PROGRESS_CAP),
      )
      report?.({ phase: 'packing', done: total, total, percent })
    },
  )

  const zipName = sanitizeFilename(
    input.zipFilename?.trim() ||
      `商品导出-${formatDate(new Date().toISOString())}.zip`,
  )
  return {
    blob: body,
    filename: zipName.endsWith('.zip') ? zipName : `${zipName}.zip`,
  }
}

export async function downloadExportImages(input: {
  token: string
  items: ExportClientItem[]
  zipFilename?: string
  forceZip?: boolean
  onProgress?: ExportProgressCallback
}): Promise<void> {
  const items = input.items.filter(Boolean)
  if (items.length === 0) throw new Error('请至少选择 1 张图片')

  if (items.length === 1 && !input.forceZip) {
    input.onProgress?.({ phase: 'fetching', done: 0, total: 1, percent: 0 })
    await downloadExportImage(input.token, items[0]!)
    input.onProgress?.({ phase: 'saving', done: 1, total: 1, percent: 100 })
    return
  }

  const { blob, filename } = await buildClientExportZip({
    token: input.token,
    items,
    zipFilename: input.zipFilename,
    onProgress: input.onProgress,
  })
  input.onProgress?.({
    phase: 'saving',
    done: items.length,
    total: items.length,
    percent: 100,
  })
  triggerBlobDownload(blob, filename)
}

/** Resolve bearer token for transfer helpers outside React. */
export function requireTransferToken(): string {
  const token = getSessionToken()
  if (!token) throw new Error('未登录')
  return token
}
