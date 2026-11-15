import type {
  ProductSetDetail,
  ProductSetListResponse,
  ProductSetSummary,
} from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { mapPool } from '../../infra/map-pool.js'
import type { ObjectStorePort } from '../../infra/object-store.js'

const INDEX_KEY = 'aicgy/image/index.json'
const CACHE_TTL_MS = 60_000
/** Bound TOS sign storms vs ThumbEnsureQueue / other hot paths. */
const SIGN_CONCURRENCY = 8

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
        throw new Error('套图索引格式无效')
      }
      this.cache = { at: now, doc }
      return doc
    } catch (err) {
      throw AppError.notFound(
        `产品套图目录不可用（${err instanceof Error ? err.message : '索引缺失'}）`,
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

    const out: ProductSetSummary[] = await mapPool(
      sets,
      SIGN_CONCURRENCY,
      async (s) => {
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
          coverKey: s.coverKey,
        }
      },
    )
    return { groups: doc.groups, sets: out }
  }

  /**
   * @param opts.preview When true, sign cover + thumbs only (folder grid).
   *   Full `imageUrl` signs are deferred to generate / download / lightbox.
   */
  async get(
    group: string,
    id: string,
    opts: { preview?: boolean } = {},
  ): Promise<ProductSetDetail> {
    const doc = await this.loadIndex()
    const s = doc.sets.find((x) => x.group === group && x.id === id)
    if (!s) throw AppError.notFound('产品套图不存在')
    const preview = Boolean(opts.preview)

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

    const scenes = await mapPool(s.scenes, SIGN_CONCURRENCY, async (sc) => {
      const imageKey = sc.imageKey ?? null
      if (preview) {
        const thumbUrl = await this.objects.getSignedUrl(
          sc.thumbKey,
          this.signedTtlSec,
        )
        return {
          name: sc.name,
          thumbUrl,
          imageUrl: null,
          imageKey,
          thumbKey: sc.thumbKey,
        }
      }

      const [thumbUrl, imageUrl] = await Promise.all([
        this.objects.getSignedUrl(sc.thumbKey, this.signedTtlSec),
        imageKey
          ? this.objects
              .getSignedUrl(imageKey, this.signedTtlSec)
              .catch(() => null)
          : Promise.resolve(null),
      ])
      return {
        name: sc.name,
        thumbUrl,
        imageUrl,
        imageKey,
        thumbKey: sc.thumbKey,
      }
    })

    return {
      id: s.id,
      group: s.group,
      name: s.name,
      count: s.count,
      coverUrl,
      coverKey: s.coverKey,
      scenes,
    }
  }
}
