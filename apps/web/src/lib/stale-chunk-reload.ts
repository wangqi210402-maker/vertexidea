/**
 * Recover from Vite/React lazy-chunk 404s after a deploy.
 *
 * Long-lived tabs keep an old entry graph that points at hashed assets that
 * no longer exist. Soft remount cannot fix that — only a full reload picks up
 * the new index.html + chunk map.
 *
 * Gate with a short session cooldown so a real outage (reload still 404s)
 * does not loop. Clear the gate after a successful module import so a later
 * deploy can recover again without waiting out the cooldown.
 */

const STORAGE_KEY = 'vi:stale-chunk-reload'
/** After an auto-reload, suppress another for this window. */
export const STALE_CHUNK_RELOAD_COOLDOWN_MS = 15_000

/** Fallback when sessionStorage is unavailable (private mode). */
let memoryArmedAt: number | null = null

const STALE_CHUNK_RE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\d]+ failed|Unable to preload CSS/i

export function isStaleChunkError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : ''
  return Boolean(msg) && STALE_CHUNK_RE.test(msg)
}

/**
 * Mark that a stale-chunk reload is in progress / recently tried.
 * @returns true if the caller should invoke `location.reload()`.
 */
export function tryBeginStaleChunkReload(
  now = Date.now(),
): boolean {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw != null) {
      const prev = Number(raw)
      if (
        Number.isFinite(prev) &&
        now - prev < STALE_CHUNK_RELOAD_COOLDOWN_MS
      ) {
        return false
      }
    }
    sessionStorage.setItem(STORAGE_KEY, String(now))
    return true
  } catch {
    if (
      memoryArmedAt != null &&
      now - memoryArmedAt < STALE_CHUNK_RELOAD_COOLDOWN_MS
    ) {
      return false
    }
    memoryArmedAt = now
    return true
  }
}

/** Clear the gate after a successful lazy import (or explicit user retry). */
export function clearStaleChunkReloadFlag(): void {
  memoryArmedAt = null
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* private mode / blocked storage */
  }
}

/**
 * If this looks like a stale deploy chunk, hard-reload once per cooldown.
 * @returns true when reload was started (page is unloading).
 */
export function reloadForStaleChunk(err: unknown): boolean {
  if (!isStaleChunkError(err)) return false
  if (!tryBeginStaleChunkReload()) return false
  globalThis.location.reload()
  return true
}
