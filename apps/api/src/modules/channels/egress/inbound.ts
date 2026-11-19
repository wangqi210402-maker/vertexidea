import { mapProxyBodyError } from './proxy-fetch.js'
import { fetchViaProxy } from './proxy-fetch.js'

export type ResultBytes = {
  body: Buffer
  mimeType: string
}

export type InboundDownloadOptions = {
  /** Used when the response omits a usable Content-Type. */
  fallback?: 'image' | 'video'
}

/**
 * Result-file HTTP. Generation downloads use this client only.
 * A null proxy means result bytes are fetched directly.
 */
export class InboundClient {
  constructor(private readonly proxyUrl: string | null) {}

  async download(
    remoteUrl: string,
    opts: InboundDownloadOptions = {},
  ): Promise<ResultBytes> {
    if (remoteUrl.startsWith('data:')) return decodeDataUri(remoteUrl, opts.fallback)
    const res = await fetchViaProxy(
      remoteUrl,
      { method: 'GET' },
      this.proxyUrl,
    )
    if (!res.ok) throw new Error(`下载结果失败 (${res.status})`)
    let ab: ArrayBuffer
    try {
      ab = await res.arrayBuffer()
    } catch (err) {
      throw mapProxyBodyError(err, '下载结果失败')
    }
    const headerType = res.headers.get('content-type')?.split(';')[0]?.trim()
    return {
      body: Buffer.from(ab),
      mimeType: mimeFrom(headerType, remoteUrl, opts.fallback),
    }
  }
}

export function createInboundClient(proxyUrl: string | null): InboundClient {
  return new InboundClient(proxyUrl)
}

function decodeDataUri(
  remoteUrl: string,
  fallback: InboundDownloadOptions['fallback'],
): ResultBytes {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(remoteUrl)
  if (!match) throw new Error('无效 data URI')
  const mimeType =
    match[1]?.trim() ||
    (fallback === 'video' ? 'video/mp4' : 'image/png')
  const isB64 = Boolean(match[2])
  const data = match[3] ?? ''
  const body = isB64
    ? Buffer.from(data, 'base64')
    : Buffer.from(decodeURIComponent(data), 'utf8')
  return { body, mimeType }
}

function mimeFrom(
  header: string | undefined,
  url: string,
  fallback: InboundDownloadOptions['fallback'],
): string {
  if (header && header !== 'application/octet-stream') return header
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(url) || fallback === 'video') {
    return 'video/mp4'
  }
  if (/\.webp(\?|#|$)/i.test(url)) return 'image/webp'
  if (/\.gif(\?|#|$)/i.test(url)) return 'image/gif'
  if (/\.png(\?|#|$)/i.test(url)) return 'image/png'
  if (/\.jpe?g(\?|#|$)/i.test(url)) return 'image/jpeg'
  return fallback === 'image' ? 'image/png' : 'application/octet-stream'
}
