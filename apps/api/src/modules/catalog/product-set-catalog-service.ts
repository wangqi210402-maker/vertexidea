import type {
  ProductSetDetail,
  ProductSetListResponse,
  ProductSetSummary,
} from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import type { ObjectStorePort } from '../../infra/object-store.js'

const INDEX_KEY = 'aicgy/image/index.json'
const CACHE_TTL_MS = 60_000

type IndexScene = {
  name: string
  thumbKey: string
  imageKey?: string | null
}

type IndexSet = {
  id: string
  group: string
  name: string
  count: number
  coverKey: string | null
  scenes: IndexScene[]
}

type IndexDoc = {
  version?: number
  groups: string[]
  sets: IndexSet[]
}

export class ProductSetCatalogService {
  private cache: { at: number; doc: IndexDoc } | null = null

  constructor(
    private readonly objects: ObjectStorePort,
    private readonly signedTtlSec: number,
  ) {}

  private async loadIndex(): Promise<IndexDoc> {
    const now = Date.now()
    if (this.cache && now - this.cache.at < CACHE_TTL_MS) {
      return this.cache.doc
    }
    try {
      const { body } = await this.objects.getObject(INDEX_KEY)
      const doc = JSON.parse(body.toString('utf8')) as IndexDoc
      if (!Array.isArray(doc.groups) || !Array.isArray(doc.sets)) {
        throw new Error('invalid index shape')
      }
      this.cache = { at: now, doc }
      return doc
    } catch (err) {
      throw AppError.notFound(
        `product-set catalog unavailable (${err instanceof Error ? err.message : 'index missing'})`,
      )
    }
  }

  async list(query: {
    group?: string
    q?: string
  }): Promise<ProductSetListResponse> {
    const doc = await this.loadIndex()
    const q = query.q?.trim().toLowerCase()
    let sets = doc.sets
    if (query.group && query.group !== 'all') {
      sets = sets.filter((s) => s.group === query.group)
    }
    if (q) {
      sets = sets.filter(
        (s) =>
          s.id.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.group.toLowerCase().includes(q),
      )
    }

    const out: ProductSetSummary[] = await Promise.all(
      sets.map(async (s) => {
        let coverUrl: string | null = null
        if (s.coverKey) {
          try {
            coverUrl = await this.objects.getSignedUrl(
              s.coverKey,
              this.signedTtlSec,
            )
          } catch {
            coverUrl = null
          }
        }
        return {
          id: s.id,
          group: s.group,
          name: s.name,
          count: s.count,
          coverUrl,
        }
      }),
    )
    return { groups: doc.groups, sets: out }
  }

  async get(group: string, id: string): Promise<ProductSetDetail> {
    const doc = await this.loadIndex()
    const s = doc.sets.find((x) => x.group === group && x.id === id)
    if (!s) throw AppError.notFound('product set not found')

    let coverUrl: string | null = null
    if (s.coverKey) {
      try {
        coverUrl = await this.objects.getSignedUrl(
          s.coverKey,
          this.signedTtlSec,
        )
      } catch {
        coverUrl = null
      }
    }

    const scenes = await Promise.all(
      s.scenes.map(async (sc) => {
        const thumbUrl = await this.objects.getSignedUrl(
          sc.thumbKey,
          this.signedTtlSec,
        )
        let imageUrl: string | null = null
        if (sc.imageKey) {
          try {
            imageUrl = await this.objects.getSignedUrl(
              sc.imageKey,
              this.signedTtlSec,
            )
          } catch {
            imageUrl = null
          }
        }
        return {
          name: sc.name,
          thumbUrl,
          imageUrl,
          imageKey: sc.imageKey ?? null,
          thumbKey: sc.thumbKey,
        }
      }),
    )

    return {
      id: s.id,
      group: s.group,
      name: s.name,
      count: s.count,
      coverUrl,
      scenes,
    }
  }
}
