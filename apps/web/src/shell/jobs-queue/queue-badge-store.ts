import { capIds, type BadgeMemory } from './queue-badge.ts'

export type BadgeStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type BadgePersisted = {
  attentionIds: string[]
  ackedIds: string[]
}

const EMPTY: BadgePersisted = { attentionIds: [], ackedIds: [] }

export function badgeStorageKey(userId: string): string {
  return `vi.jobsQueue.badge.${userId}`
}

function asIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((id): id is string => typeof id === 'string')
}

export function readBadgePersisted(
  storage: BadgeStorage,
  userId: string,
): BadgePersisted {
  try {
    const raw = storage.getItem(badgeStorageKey(userId))
    if (!raw) return { ...EMPTY }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY }
    const bag = parsed as { attentionIds?: unknown; ackedIds?: unknown }
    return {
      attentionIds: capIds(asIds(bag.attentionIds)),
      ackedIds: capIds(asIds(bag.ackedIds)),
    }
  } catch {
    return { ...EMPTY }
  }
}

export function writeBadgePersisted(
  storage: BadgeStorage,
  userId: string,
  memory: Pick<BadgeMemory, 'attentionIds' | 'ackedIds'>,
): void {
  const payload: BadgePersisted = {
    attentionIds: capIds(memory.attentionIds),
    ackedIds: capIds(memory.ackedIds),
  }
  storage.setItem(badgeStorageKey(userId), JSON.stringify(payload))
}
