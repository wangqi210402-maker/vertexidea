export type IndexableEntity = {
  id: string
  /** Primary searchable text fields. */
  text: string[]
  tags?: string[]
  /** Optional numeric boost (higher = better). */
  boost?: number
  /** ISO timestamp used for recency tie-break. */
  updatedAt?: string
}

export type EntityIndex<T extends IndexableEntity = IndexableEntity> = {
  byId: ReadonlyMap<string, T>
  /** token → entity ids containing that token */
  inverted: ReadonlyMap<string, readonly string[]>
  orderedIds: readonly string[]
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
}

/**
 * Build an in-memory inverted index for mock/api search.
 * Not for use in `apps/web`.
 */
export function createEntityIndex<T extends IndexableEntity>(
  entities: readonly T[],
): EntityIndex<T> {
  const byId = new Map<string, T>()
  const inverted = new Map<string, string[]>()
  const orderedIds: string[] = []

  for (const entity of entities) {
    byId.set(entity.id, entity)
    orderedIds.push(entity.id)

    const bag = new Set<string>()
    for (const field of entity.text) {
      for (const token of tokenize(field)) bag.add(token)
    }
    for (const tag of entity.tags ?? []) {
      for (const token of tokenize(tag)) bag.add(token)
    }

    for (const token of bag) {
      const list = inverted.get(token)
      if (list) list.push(entity.id)
      else inverted.set(token, [entity.id])
    }
  }

  return {
    byId,
    inverted,
    orderedIds,
  }
}
