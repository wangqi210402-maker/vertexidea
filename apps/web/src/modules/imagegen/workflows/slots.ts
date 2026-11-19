import {
  IMAGEGEN_SHORTCUT_FEATURE_IDS,
  isImagegenShortcutFeatureId,
  type ImagegenShortcutFeatureId,
} from '@vertexidea/shared'

export const EPHEMERAL_STORAGE_KEY = 'vertexidea.imagegen.ephemeral'

type EphemeralStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readStoredEphemeral(
  storage: Pick<Storage, 'getItem'> | null,
): ImagegenShortcutFeatureId | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(EPHEMERAL_STORAGE_KEY)
    return isImagegenShortcutFeatureId(raw) ? raw : null
  } catch {
    return null
  }
}

export function writeStoredEphemeral(
  storage: EphemeralStorage | null,
  id: ImagegenShortcutFeatureId | null,
): void {
  if (!storage) return
  try {
    if (id) storage.setItem(EPHEMERAL_STORAGE_KEY, id)
    else storage.removeItem(EPHEMERAL_STORAGE_KEY)
  } catch {
    // Private mode can reject sessionStorage. The in-memory slot still updates.
  }
}

/** Step one slot through the full feature list. Other slots stay put. */
export function cycleShortcutSlot(
  draft: readonly ImagegenShortcutFeatureId[],
  index: number,
  dir: -1 | 1,
): ImagegenShortcutFeatureId[] {
  const current = draft[index]
  if (!current) return [...draft]
  const catalog = IMAGEGEN_SHORTCUT_FEATURE_IDS
  const at = catalog.indexOf(current)
  const start = at < 0 ? 0 : at
  const next = catalog[(start + dir + catalog.length) % catalog.length]
  if (!next) return [...draft]
  return replaceShortcutSlot(draft, index, next)
}

/** Replace one shortcut slot. A feature already used in another slot stays there. */
export function replaceShortcutSlot(
  draft: readonly ImagegenShortcutFeatureId[],
  index: number,
  id: ImagegenShortcutFeatureId,
): ImagegenShortcutFeatureId[] {
  if (index < 0 || index >= draft.length || draft[index] === id) return [...draft]
  const next = [...draft]
  next[index] = id
  return next
}

export function browserSession(): EphemeralStorage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}
