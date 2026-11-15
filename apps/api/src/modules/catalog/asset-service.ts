import { eq, and, desc } from 'drizzle-orm'
import { assets } from '@vertexidea/db'
import type {
  Asset,
  CreateAssetRequest,
  Page,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { RedisEntitySearch } from '../../infra/search-index.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { PLACEHOLDER_PNG } from '../../infra/object-store.js'
import { resolveStillImageThumb } from '../../infra/image-thumb.js'
import { maybeRewriteMp4Faststart } from '../../infra/video-progressive.js'
import { resolveVideoPosterThumb } from '../../infra/video-thumb.js'
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import type { AuthContext } from '../identity/auth-service.js'

const CATALOG_TYPE = 'assets'
const MAX_BYTES = 50 * 1024 * 1024

export class AssetService {
  constructor(
    private readonly db: Db,
    private readonly search: RedisEntitySearch,
    private readonly objects: ObjectStorePort,
    private readonly signedTtlSec: number,
    private readonly hot: ReadCache,
  ) {}

  private hotRead<T>(
    auth: AuthContext,
    variant: unknown,
    load: () => Promise<T>,
    negative = false,
  ): Promise<T> {
    return this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      resource: HotResource.assets,
      variant,
      signedTtlSec: this.signedTtlSec,
      negative,
      load,
    })
  }

  private dropHot(auth: AuthContext): Promise<void> {
    return this.hot.invalidate({
      orgId: auth.orgId,
      projectId: auth.projectId,
      resource: HotResource.assets,
    })
  }

  async list(
    auth: AuthContext,
    query: {
      q?: string
      page?: number
      pageSize?: number
      kind?: string
      sort?: string
    },
  ): Promise<Page<Asset>> {
    return this.hotRead(
      auth,
      {
        op: 'list',
        q: query.q?.trim() ?? '',
        kind: query.kind ?? '',
        sort: query.sort ?? 'new',
        page: Math.max(1, query.page ?? 1),
        pageSize: Math.min(100, Math.max(1, query.pageSize ?? 20)),
      },
      () => this.listCold(auth, query),
    )
  }

  private async listCold(
    auth: AuthContext,
    query: {
      q?: string
      page?: number
      pageSize?: number
      kind?: string
      sort?: string
    },
  ): Promise<Page<Asset>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))

    let rows = await this.db
      .select()
      .from(assets)
      .where(
        and(
          eq(assets.orgId, auth.orgId),
          eq(assets.projectId, auth.projectId),
        ),
      )
      .orderBy(desc(assets.createdAt))

    if (query.kind) {
      rows = rows.filter((r) => r.kind === query.kind)
    }
    if (query.q?.trim()) {
      const hits = await this.search.search(
        auth.orgId,
        CATALOG_TYPE,
        query.q.trim(),
        { limit: 500, projectId: auth.projectId },
      )
      const set = new Set(hits.map((h) => h.entity.id))
      rows = rows.filter((r) => set.has(r.id))
    }

    const sort = query.sort ?? 'new'
    if (sort === 'old') rows = [...rows].sort((a, b) => +a.createdAt - +b.createdAt)
    if (sort === 'big') rows = [...rows].sort((a, b) => b.sizeBytes - a.sizeBytes)
    if (sort === 'small')
      rows = [...rows].sort((a, b) => a.sizeBytes - b.sizeBytes)

    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const items: Asset[] = []
    for (const row of slice) {
      items.push(await this.toDto(row))
    }
    return { items, page, pageSize, total, nextCursor: null }
  }

  async get(auth: AuthContext, id: string): Promise<Asset> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    const asset = await this.hotRead<Asset | null>(
      auth,
      { op: 'get', id },
      () => this.loadOne(auth, id),
      true,
    )
    if (!asset) throw AppError.notFound('素材不存在')
    return asset
  }

  private async loadOne(
    auth: AuthContext,
    id: string,
  ): Promise<Asset | null> {
    const [row] = await this.db
      .select()
      .from(assets)
      .where(
        and(
          eq(assets.id, id),
          eq(assets.orgId, auth.orgId),
          eq(assets.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) return null
    return this.toDto(row)
  }

  async create(
    auth: AuthContext,
    body: CreateAssetRequest,
  ): Promise<Asset> {
    if (!body.name?.trim()) throw AppError.validation('请填写名称')
    if (!body.kind) throw AppError.validation('缺少类型')
    if (!body.mimeType) throw AppError.validation('缺少 MIME 类型')
    if (body.sizeBytes != null && body.sizeBytes > MAX_BYTES) {
      throw AppError.validation('文件过大')
    }

    const id = newId('ast')
    const now = new Date()
    let objectKey: string | null = null
    let bucket: string | null = null
    let sizeBytes = body.sizeBytes ?? 0
    let storedUrl = body.url ?? ''

    const claimed = body.objectKey?.trim()
    const claimedThumb = body.thumbObjectKey?.trim() || null
    if (claimedThumb) {
      const prefix = `${auth.orgId}/${auth.projectId}/`
      if (!claimedThumb.startsWith(prefix)) {
        throw AppError.validation('缩略图键超出租户范围')
      }
    }
    if (claimed) {
      const prefix = `${auth.orgId}/${auth.projectId}/`
      if (!claimed.startsWith(prefix)) {
        throw AppError.validation('对象键超出租户范围')
      }
      // Client already PUT bytes via presigned URL (or upload proxy).
      objectKey = claimed
      bucket = null
      storedUrl = ''
    } else {
      const bytes = tryDecodeDataUrl(body.url)
      if (bytes) {
        objectKey = `${auth.orgId}/${auth.projectId}/assets/${id}`
        const putBody =
          body.kind === 'video'
            ? await maybeRewriteMp4Faststart(bytes, body.mimeType)
            : bytes
        const put = await this.objects.put({
          key: objectKey,
          body: putBody,
          contentType: body.mimeType,
        })
        bucket = put.bucket
        sizeBytes = putBody.byteLength
        storedUrl = ''
      } else if (!body.url?.trim()) {
        objectKey = `${auth.orgId}/${auth.projectId}/assets/${id}`
        const put = await this.objects.put({
          key: objectKey,
          body: PLACEHOLDER_PNG,
          contentType: 'image/png',
        })
        bucket = put.bucket
        sizeBytes = PLACEHOLDER_PNG.byteLength
        storedUrl = ''
      }
    }

    let thumbObjectKey = claimedThumb
    if (objectKey && body.kind === 'image') {
      thumbObjectKey = await resolveStillImageThumb(
        this.objects,
        objectKey,
        claimedThumb,
      )
    } else if (objectKey && body.kind === 'video') {
      thumbObjectKey = await resolveVideoPosterThumb(
        this.objects,
        objectKey,
        claimedThumb,
      )
    }

    await this.db.insert(assets).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      name: body.name.trim(),
      kind: body.kind,
      mimeType: body.mimeType,
      sizeBytes,
      url: storedUrl,
      objectKey,
      thumbObjectKey,
      bucket,
      sku: body.sku ?? null,
      width: body.width ?? null,
      height: body.height ?? null,
      durationMs: body.durationMs ?? null,
      tags: body.tags ?? [],
      visibility: 'project',
      createdAt: now,
      updatedAt: now,
    })

    await this.dropHot(auth)
    const dto = await this.get(auth, id)
    await this.search.upsert(auth.orgId, CATALOG_TYPE, {
      id,
      text: [dto.name, dto.kind, dto.mimeType, dto.sku ?? ''],
      tags: dto.tags,
      updatedAt: dto.updatedAt,
      projectId: auth.projectId,
    })
    await this.dropHot(auth)
    return dto
  }

  async delete(auth: AuthContext, id: string): Promise<{ deleted: string }> {
    const [row] = await this.db
      .select()
      .from(assets)
      .where(
        and(
          eq(assets.id, id),
          eq(assets.orgId, auth.orgId),
          eq(assets.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('素材不存在')

    await this.db.delete(assets).where(eq(assets.id, id))
    await this.search.remove(auth.orgId, CATALOG_TYPE, id)
    if (row.objectKey && this.objects.delete) {
      try {
        await this.objects.delete(row.objectKey)
      } catch {
        /* object GC is best-effort; DB row already gone */
      }
    }
    if (row.thumbObjectKey && this.objects.delete) {
      try {
        await this.objects.delete(row.thumbObjectKey)
      } catch {
        /* best-effort */
      }
    }
    await this.dropHot(auth)
    return { deleted: id }
  }

  private async toDto(row: typeof assets.$inferSelect): Promise<Asset> {
    let url = row.url
    if (row.objectKey) {
      url = await this.objects.getSignedUrl(row.objectKey, this.signedTtlSec)
    }
    let thumbUrl: string | null = url
    const thumbKey = row.thumbObjectKey?.trim() || null
    if (thumbKey) {
      try {
        thumbUrl = await this.objects.getSignedUrl(thumbKey, this.signedTtlSec)
      } catch {
        thumbUrl = url
      }
    }
    return {
      id: row.id,
      name: row.name,
      kind: row.kind as Asset['kind'],
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      url,
      thumbUrl,
      objectKey: row.objectKey,
      thumbObjectKey: thumbKey,
      sku: row.sku,
      width: row.width,
      height: row.height,
      durationMs: row.durationMs,
      tags: row.tags ?? [],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}

function tryDecodeDataUrl(url: string | undefined): Buffer | null {
  if (!url?.startsWith('data:')) return null
  const comma = url.indexOf(',')
  if (comma < 0) return null
  const meta = url.slice(0, comma)
  const data = url.slice(comma + 1)
  try {
    if (meta.includes(';base64')) return Buffer.from(data, 'base64')
    return Buffer.from(decodeURIComponent(data), 'utf8')
  } catch {
    return null
  }
}
