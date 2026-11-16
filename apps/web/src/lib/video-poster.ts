export type CaptureVideoPosterOptions = {
  /** Seek target in seconds; default 0.1 avoids a fully black frame-0. */
  seekSeconds?: number
  /** Overall timeout in ms; default 15000. */
  timeoutMs?: number
  mimeType?: 'image/webp' | 'image/jpeg'
  quality?: number
  /** Longest edge in px; default 1280. */
  maxEdge?: number
}

export const VIDEO_POSTER_ERROR =
  '无法从视频生成封面，请手动上传封面图'

/** Pure: fit source into maxEdge box, preserving aspect ratio. */
export function computePosterSize(
  width: number,
  height: number,
  maxEdge = 1280,
): { width: number; height: number } {
  const w = Math.max(1, Math.floor(width))
  const h = Math.max(1, Math.floor(height))
  const edge = Math.max(1, Math.floor(maxEdge))
  const long = Math.max(w, h)
  if (long <= edge) return { width: w, height: h }
  const scale = edge / long
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  }
}

export function posterFileName(
  sourceName: string,
  mimeType: 'image/webp' | 'image/jpeg',
): string {
  const base = sourceName.replace(/\.[^.]+$/, '') || 'poster'
  const ext = mimeType === 'image/jpeg' ? 'jpg' : 'webp'
  return `${base}-poster.${ext}`
}

function revokeIfBlobUrl(url: string, owned: boolean) {
  if (owned) URL.revokeObjectURL(url)
}

/**
 * Read media duration in whole seconds from a local File (browser only).
 * Returns null when unavailable (SSR, decode failure, or non-finite duration).
 */
export async function measureVideoDurationSec(
  source: File,
  timeoutMs = 15_000,
): Promise<number | null> {
  if (typeof document === 'undefined') return null
  const url = URL.createObjectURL(source)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'metadata'
  video.setAttribute('playsinline', '')

  try {
    return await new Promise<number | null>((resolve) => {
      let settled = false
      const finish = (value: number | null) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        resolve(value)
      }
      const timer = window.setTimeout(() => finish(null), timeoutMs)
      video.onloadedmetadata = () => {
        const d = video.duration
        if (!Number.isFinite(d) || d < 1) {
          finish(null)
          return
        }
        finish(Math.round(d))
      }
      video.onerror = () => finish(null)
      video.src = url
      video.load()
    })
  } finally {
    revokeIfBlobUrl(url, true)
  }
}

/**
 * Capture a still from a video File / object URL via canvas.
 * Browser-only — throws VIDEO_POSTER_ERROR on timeout / decode / empty frame.
 */
export async function captureVideoPoster(
  source: File | string,
  opts: CaptureVideoPosterOptions = {},
): Promise<File> {
  if (typeof document === 'undefined') {
    throw new Error(VIDEO_POSTER_ERROR)
  }

  const seekSeconds = opts.seekSeconds ?? 0.1
  const timeoutMs = opts.timeoutMs ?? 15_000
  const mimeType = opts.mimeType ?? 'image/webp'
  const quality = opts.quality ?? 0.86
  const maxEdge = opts.maxEdge ?? 1280

  const ownedUrl = typeof source !== 'string'
  const url =
    typeof source === 'string' ? source : URL.createObjectURL(source)
  const sourceName =
    typeof source === 'string' ? 'video' : source.name || 'video'

  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.setAttribute('playsinline', '')
  video.crossOrigin = 'anonymous'

  try {
    const file = await new Promise<File>((resolve, reject) => {
      let settled = false
      const timer = window.setTimeout(() => {
        fail(VIDEO_POSTER_ERROR)
      }, timeoutMs)

      const cleanup = () => {
        window.clearTimeout(timer)
        video.removeAttribute('src')
        video.load()
        video.onloadedmetadata = null
        video.onseeked = null
        video.onerror = null
      }

      const fail = (message: string) => {
        if (settled) return
        settled = true
        cleanup()
        reject(new Error(message))
      }

      const succeed = (blob: Blob) => {
        if (settled) return
        settled = true
        cleanup()
        resolve(
          new File([blob], posterFileName(sourceName, mimeType), {
            type: mimeType,
          }),
        )
      }

      video.onerror = () => fail(VIDEO_POSTER_ERROR)

      video.onloadedmetadata = () => {
        const duration = Number.isFinite(video.duration) ? video.duration : 0
        const target =
          duration > 0
            ? Math.min(seekSeconds, Math.max(0, duration - 0.05))
            : seekSeconds
        try {
          video.currentTime = target
        } catch {
          fail(VIDEO_POSTER_ERROR)
        }
      }

      video.onseeked = () => {
        try {
          const { width, height } = computePosterSize(
            video.videoWidth,
            video.videoHeight,
            maxEdge,
          )
          if (width < 2 || height < 2) {
            fail(VIDEO_POSTER_ERROR)
            return
          }
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            fail(VIDEO_POSTER_ERROR)
            return
          }
          ctx.drawImage(video, 0, 0, width, height)
          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size <= 0) {
                fail(VIDEO_POSTER_ERROR)
                return
              }
              succeed(blob)
            },
            mimeType,
            quality,
          )
        } catch {
          fail(VIDEO_POSTER_ERROR)
        }
      }

      video.src = url
      video.load()
    })

    return file
  } finally {
    revokeIfBlobUrl(url, ownedUrl)
  }
}
