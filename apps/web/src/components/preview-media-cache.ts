/**
 * Warm LRU of HTMLVideoElement for hover progressive previews.
 * leave → pause/seek(0) only; idle / capacity eviction unloads src.
 */

export type PreviewMediaCacheOptions = {
  maxEntries?: number
  idleEvictMs?: number
  /** Injected for tests. */
  createVideo?: () => HTMLVideoElement
  now?: () => number
}

type Entry = {
  url: string
  video: HTMLVideoElement
  lastUsed: number
  idleTimer: ReturnType<typeof setTimeout> | null
}

const DEFAULT_MAX = 4
const DEFAULT_IDLE_MS = 30_000

function unloadVideo(video: HTMLVideoElement): void {
  try {
    video.pause()
  } catch {
    /* ignore */
  }
  video.removeAttribute('src')
  video.load()
}

function defaultCreateVideo(): HTMLVideoElement {
  const video = document.createElement('video')
  video.muted = true
  video.defaultMuted = true
  video.playsInline = true
  video.loop = true
  video.preload = 'auto'
  video.setAttribute('playsinline', '')
  video.setAttribute('webkit-playsinline', '')
  return video
}

export function createPreviewMediaCache(opts: PreviewMediaCacheOptions = {}) {
  const maxEntries = opts.maxEntries ?? DEFAULT_MAX
  const idleEvictMs = opts.idleEvictMs ?? DEFAULT_IDLE_MS
  const createVideo = opts.createVideo ?? defaultCreateVideo
  const now = opts.now ?? (() => Date.now())

  const map = new Map<string, Entry>()

  function clearIdle(entry: Entry): void {
    if (entry.idleTimer != null) {
      clearTimeout(entry.idleTimer)
      entry.idleTimer = null
    }
  }

  function hardEvict(url: string): void {
    const entry = map.get(url)
    if (!entry) return
    clearIdle(entry)
    unloadVideo(entry.video)
    entry.video.remove()
    map.delete(url)
  }

  function scheduleIdle(entry: Entry): void {
    clearIdle(entry)
    entry.idleTimer = setTimeout(() => {
      hardEvict(entry.url)
    }, idleEvictMs)
  }

  function evictOldestIfNeeded(): void {
    while (map.size >= maxEntries) {
      let oldest: Entry | null = null
      for (const e of map.values()) {
        if (!oldest || e.lastUsed < oldest.lastUsed) oldest = e
      }
      if (!oldest) break
      hardEvict(oldest.url)
    }
  }

  return {
    size(): number {
      return map.size
    },

    has(url: string): boolean {
      return map.has(url)
    },

    /** Get or create a warmed video element for url (does not play). */
    acquire(url: string): HTMLVideoElement {
      const key = url.trim()
      if (!key) throw new Error('preview url required')

      const hit = map.get(key)
      if (hit) {
        clearIdle(hit)
        hit.lastUsed = now()
        // Move to end for Map insertion-order friendliness
        map.delete(key)
        map.set(key, hit)
        return hit.video
      }

      evictOldestIfNeeded()
      const video = createVideo()
      video.src = key
      const entry: Entry = {
        url: key,
        video,
        lastUsed: now(),
        idleTimer: null,
      }
      map.set(key, entry)
      return video
    },

    /** Stop playback but keep buffered element warm. */
    releasePlay(url: string): void {
      const entry = map.get(url.trim())
      if (!entry) return
      try {
        entry.video.pause()
        entry.video.currentTime = 0
      } catch {
        /* ignore seek errors while not ready */
      }
      entry.lastUsed = now()
      scheduleIdle(entry)
    },

    touch(url: string): void {
      const entry = map.get(url.trim())
      if (!entry) return
      clearIdle(entry)
      entry.lastUsed = now()
    },

    /** Force unload (tests / teardown). */
    evict(url: string): void {
      hardEvict(url.trim())
    },

    clear(): void {
      for (const url of [...map.keys()]) hardEvict(url)
    },
  }
}

export type PreviewMediaCache = ReturnType<typeof createPreviewMediaCache>

/** App-wide warm cache for MediaWall hover previews. */
export const previewMediaCache = createPreviewMediaCache()
