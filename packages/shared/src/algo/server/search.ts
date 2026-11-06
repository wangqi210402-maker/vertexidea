import type { EntityIndex, IndexableEntity } from './entity-index.js'

export type SearchHit<T extends IndexableEntity = IndexableEntity> = {
  entity: T
  score: number
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
}

/**
 * Rank entities by token overlap + boost + mild recency.
 * Empty query returns all entities ordered by boost/recency.
 */
export function searchRank<T extends IndexableEntity>(
  index: EntityIndex<T>,
  query: string,
  options?: { limit?: number },
): SearchHit<T>[] {
  const limit = options?.limit ?? 50
  const tokens = tokenizeQuery(query)

  const scores = new Map<string, number>()

  if (tokens.length === 0) {
    for (const id of index.orderedIds) {
      scores.set(id, 0)
    }
  } else {
    for (const token of tokens) {
      const ids = index.inverted.get(token)
      if (!ids) continue
      for (const id of ids) {
        scores.set(id, (scores.get(id) ?? 0) + 1)
      }
    }
  }

  const hits: SearchHit<T>[] = []
  for (const [id, base] of scores) {
    const entity = index.byId.get(id)
    if (!entity) continue
    const boost = entity.boost ?? 0
    const recency =
      entity.updatedAt != null
        ? Math.min(1, Date.parse(entity.updatedAt) / 1e13)
        : 0
    hits.push({ entity, score: base + boost * 0.1 + recency * 0.01 })
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.entity.id.localeCompare(b.entity.id)
  })

  return hits.slice(0, limit)
}
