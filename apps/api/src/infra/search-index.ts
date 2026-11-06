import type { Redis } from 'ioredis'
import {
  createEntityIndex,
  searchRank,
  type IndexableEntity,
  type SearchHit,
} from '@vertexidea/shared/algo/server'

/**
 * Redis entity index aligned with createEntityIndex / searchRank semantics.
 *
 * Keys:
 *   idx:{org}:{type}:inv:{token} â†?SET entityIds
 *   idx:{org}:{type}:doc:{id}    â†?HASH text fields / boost / updatedAt / tags
 *   idx:{org}:{type}:ordered     â†?ZSET id â†?score (updatedAt ms)
 */

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
}

function invKey(orgId: string, type: string, token: string): string {
  return `idx:${orgId}:${type}:inv:${token}`
}

function docKey(orgId: string, type: string, id: string): string {
  return `idx:${orgId}:${type}:doc:${id}`
}

function orderedKey(orgId: string, type: string): string {
  return `idx:${orgId}:${type}:ordered`
}

export type IndexDoc = IndexableEntity & {
  projectId?: string
}

export class RedisEntitySearch {
  constructor(private readonly redis: Redis) {}

  async upsert(
    orgId: string,
    type: string,
    entity: IndexDoc,
  ): Promise<void> {
    await this.remove(orgId, type, entity.id)

    const bag = new Set<string>()
    for (const field of entity.text) {
      for (const token of tokenize(field)) bag.add(token)
    }
    for (const tag of entity.tags ?? []) {
      for (const token of tokenize(tag)) bag.add(token)
    }

    const pipeline = this.redis.pipeline()
    for (const token of bag) {
      pipeline.sadd(invKey(orgId, type, token), entity.id)
    }
    pipeline.hset(docKey(orgId, type, entity.id), {
      id: entity.id,
      text: JSON.stringify(entity.text),
      tags: JSON.stringify(entity.tags ?? []),
      boost: String(entity.boost ?? 0),
      updatedAt: entity.updatedAt ?? '',
      projectId: entity.projectId ?? '',
    })
    const score =
      entity.updatedAt != null ? Date.parse(entity.updatedAt) || 0 : 0
    pipeline.zadd(orderedKey(orgId, type), score, entity.id)
    await pipeline.exec()
  }

  async remove(orgId: string, type: string, id: string): Promise<void> {
    const raw = await this.redis.hgetall(docKey(orgId, type, id))
    if (!raw || Object.keys(raw).length === 0) {
      await this.redis.zrem(orderedKey(orgId, type), id)
      return
    }
    const text = safeJsonArray(raw.text)
    const tags = safeJsonArray(raw.tags)
    const bag = new Set<string>()
    for (const field of text) {
      for (const token of tokenize(field)) bag.add(token)
    }
    for (const tag of tags) {
      for (const token of tokenize(tag)) bag.add(token)
    }
    const pipeline = this.redis.pipeline()
    for (const token of bag) {
      pipeline.srem(invKey(orgId, type, token), id)
    }
    pipeline.del(docKey(orgId, type, id))
    pipeline.zrem(orderedKey(orgId, type), id)
    await pipeline.exec()
  }

  /**
   * Load docs into an in-memory EntityIndex and run shared searchRank
   * so ranking semantics stay identical to mock/algo/server.
   */
  async search(
    orgId: string,
    type: string,
    query: string,
    options?: { limit?: number; projectId?: string },
  ): Promise<SearchHit<IndexDoc>[]> {
    const limit = options?.limit ?? 50
    const tokens = tokenize(query)

    let candidateIds: string[]
    if (tokens.length === 0) {
      candidateIds = await this.redis.zrevrange(
        orderedKey(orgId, type),
        0,
        Math.max(limit * 4, 200) - 1,
      )
    } else {
      const sets = tokens.map((t) => invKey(orgId, type, t))
      const union = await this.redis.sunion(...sets)
      candidateIds = union
    }

    const entities: IndexDoc[] = []
    if (candidateIds.length > 0) {
      const pipeline = this.redis.pipeline()
      for (const id of candidateIds) {
        pipeline.hgetall(docKey(orgId, type, id))
      }
      const rows = await pipeline.exec()
      for (const row of rows ?? []) {
        const [, data] = row as [Error | null, Record<string, string>]
        if (!data || !data.id) continue
        if (
          options?.projectId &&
          data.projectId &&
          data.projectId !== options.projectId
        ) {
          continue
        }
        entities.push({
          id: data.id,
          text: safeJsonArray(data.text),
          tags: safeJsonArray(data.tags),
          boost: Number(data.boost ?? 0),
          updatedAt: data.updatedAt || undefined,
          projectId: data.projectId || undefined,
        })
      }
    }

    const index = createEntityIndex(entities)
    return searchRank(index, query, { limit })
  }
}

function safeJsonArray(raw: string | undefined): string[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}
