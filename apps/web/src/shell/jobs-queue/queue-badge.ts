/** How many ids to remember. Older ids fall off the front. */
export const BADGE_ID_CAP = 200

export const EXECUTING_JOB_STATUSES = 'queued,running'
export const PROBLEM_JOB_STATUSES = 'partial,failed,cancelled'

export type BadgeTone = 'executing' | 'attention' | 'idle'

export type QueueBadge = {
  tone: BadgeTone
  count: number
}

/**
 * `watchedIds` lives for this browser session. `attentionIds` and `ackedIds`
 * are the part that survives a reload.
 */
export type BadgeMemory = {
  primed: boolean
  watchedIds: string[]
  attentionIds: string[]
  ackedIds: string[]
}

export type BadgeSnapshot = {
  executingTotal: number
  executingIds: readonly string[]
  problemIds: readonly string[]
  failedEventIds?: readonly string[]
  onJobsPage: boolean
  acknowledge: boolean
}

export function emptyBadgeMemory(): BadgeMemory {
  return { primed: false, watchedIds: [], attentionIds: [], ackedIds: [] }
}

/** Keep the newest distinct ids, dropping older ones past `cap`. */
export function capIds(ids: readonly string[], cap = BADGE_ID_CAP): string[] {
  const seen = new Set<string>()
  const newestFirst: string[] = []
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const id = ids[i]?.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    newestFirst.push(id)
    if (newestFirst.length >= cap) break
  }
  return newestFirst.reverse()
}

export function presentQueueBadge(
  executingTotal: number,
  attentionIds: readonly string[],
): QueueBadge {
  const running = Number.isFinite(executingTotal)
    ? Math.max(0, Math.trunc(executingTotal))
    : 0
  if (running > 0) return { tone: 'executing', count: running }
  if (attentionIds.length > 0) {
    return { tone: 'attention', count: attentionIds.length }
  }
  return { tone: 'idle', count: 0 }
}

/**
 * One poll. The first call only records who is executing. Later calls turn
 * a watched id red when it shows up as partial, failed, or cancelled.
 * Successes drop out. A positive executing total hides any stored red count.
 */
export function reduceQueueBadge(
  memory: BadgeMemory,
  snapshot: BadgeSnapshot,
): { memory: BadgeMemory; badge: QueueBadge } {
  const executingTotal = Number.isFinite(snapshot.executingTotal)
    ? Math.max(0, Math.trunc(snapshot.executingTotal))
    : 0
  const executing = new Set(snapshot.executingIds.filter((id) => id.trim()))
  const problem = new Set(
    [...snapshot.problemIds, ...(snapshot.failedEventIds ?? [])].filter(
      (id) => id.trim(),
    ),
  )
  const acked = new Set(memory.ackedIds)
  let attention = memory.attentionIds.filter((id) => !acked.has(id))

  if (memory.primed) {
    const left = memory.watchedIds.filter((id) => !executing.has(id))
    const newlyBad = left.filter((id) => problem.has(id) && !acked.has(id))
    const failedWhileListed = (snapshot.failedEventIds ?? []).filter(
      (id) => memory.watchedIds.includes(id) && !acked.has(id),
    )
    attention = [...attention, ...newlyBad, ...failedWhileListed]
  }

  // First poll records whoever is executing and does not mine older problems.
  const watched = capIds([...executing])

  if (snapshot.acknowledge || snapshot.onJobsPage) {
    const next: BadgeMemory = {
      primed: true,
      watchedIds: watched,
      attentionIds: [],
      ackedIds: capIds([...memory.ackedIds, ...attention]),
    }
    return { memory: next, badge: presentQueueBadge(executingTotal, []) }
  }

  const next: BadgeMemory = {
    primed: true,
    watchedIds: watched,
    attentionIds: capIds(attention),
    ackedIds: capIds(memory.ackedIds),
  }
  return {
    memory: next,
    badge: presentQueueBadge(executingTotal, next.attentionIds),
  }
}

/** Clear the red count without forgetting who is still executing. */
export function acknowledgeBadge(
  memory: BadgeMemory,
  executingTotal: number,
): { memory: BadgeMemory; badge: QueueBadge } {
  const next: BadgeMemory = {
    ...memory,
    attentionIds: [],
    ackedIds: capIds([...memory.ackedIds, ...memory.attentionIds]),
  }
  return { memory: next, badge: presentQueueBadge(executingTotal, []) }
}
