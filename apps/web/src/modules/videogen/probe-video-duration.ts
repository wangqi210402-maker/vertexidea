/** Read HTMLMediaElement duration. Null when the file cannot be probed. */
export function probeVideoDurationMs(
  url: string,
  timeoutMs = 8000,
): Promise<number | null> {
  const src = url.trim()
  if (!src || typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    let settled = false
    const finish = (ms: number | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      video.onloadedmetadata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve(ms)
    }
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    video.onloadedmetadata = () => {
      const duration = video.duration
      finish(
        Number.isFinite(duration) && duration > 0
          ? Math.round(duration * 1000)
          : null,
      )
    }
    video.onerror = () => finish(null)
    video.src = src
  })
}
