import { eq, and, desc } from 'drizzle-orm'
import { templates } from '@vertexidea/db'
import {
  VIDEOGEN_WALL_CATEGORIES,
  VIDEOGEN_WALL_DEFAULT_CATEGORY_ID,
  isVideogenWallCategoryId,
  type CreateTemplateRequest,
  type Page,
  type Template,
  type VideoTemplateCatalogResponse,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { RedisEntitySearch } from '../../infra/search-index.js'
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import type { AuthContext } from '../identity/auth-service.js'
import {
  CATALOG_SIGNED_CACHE_CONTROL,
  catalogSignWindow,
  unsignedObjectKeyFromMediaUrl,
} from './catalog-media-url.js'

const CATALOG_TYPE = 'templates'

export class TemplateService {
  constructor(
    private readonly db: Db,
    private readonly search: RedisEntitySearch,
    private readonly hot: ReadCache,
    private readonly objects: ObjectStorePort | null = null,
    /** Host prefix used only to recognize stored unsigned URLs. Never served as-is. */
    private readonly mediaBase: string | null = null,
  ) {}

  private async signStoredUrl(url: string | null): Promise<string | null> {
    if (!url || !this.mediaBase || !this.objects?.getWindowedSignedUrl) return url
    const key = unsignedObjectKeyFromMediaUrl(this.mediaBase, url)
    if (!key) return url
    const window = catalogSignWindow()
    return this.objects.getWindowedSignedUrl(key, {
      signingDate: window.signingDate,
      expiresInSec: window.expiresInSec,
      cacheControl: CATALOG_SIGNED_CACHE_CONTROL,
    })
  }

  private async present(
    row: typeof templates.$inferSelect,
  ): Promise<Template> {
    const dto = toDto(row)
    const [thumbUrl, previewVideoUrl] = await Promise.all([
      this.signStoredUrl(dto.thumbUrl ?? null),
      this.signStoredUrl(dto.previewVideoUrl ?? null),
    ])
    return { ...dto, thumbUrl, previewVideoUrl }
  }

  private hotRead<T>(
    auth: AuthContext,
    variant: unknown,
    load: () => Promise<T>,
    negative = false,
  ): Promise<T> {
    return this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      resource: HotResource.templates,
      variant,
      negative,
      load,
    })
  }

  private dropHot(auth: AuthContext): Promise<void> {
    return this.hot.invalidate({
      orgId: auth.orgId,
      projectId: auth.projectId,
      resource: HotResource.templates,
    })
  }

  /**
   * Guest preview: system-origin templates only (no tenant private rows).
   * Dedupes by title+kind across orgs so seed copies do not flood the wall.
   */
  async listPublicSystem(query: {
    q?: string
    page?: number
    pageSize?: number
    kind?: string
  }): Promise<Page<Template>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))
    let rows = await this.db
      .select()
      .from(templates)
      .where(eq(templates.origin, 'system'))
      .orderBy(desc(templates.updatedAt))

    if (query.kind) rows = rows.filter((r) => r.kind === query.kind)
    if (query.q?.trim()) {
      const q = query.q.trim().toLowerCase()
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.moduleId.toLowerCase().includes(q),
      )
    }

    const seen = new Set<string>()
    const deduped: typeof rows = []
    for (const row of rows) {
      const key = `${row.kind}:${row.title}`
      if (seen.has(key)) continue
      seen.add(key)
      deduped.push(row)
    }

    const total = deduped.length
    const slice = deduped.slice((page - 1) * pageSize, page * pageSize)
    return {
      items: await Promise.all(slice.map((row) => this.present(row))),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }

  /**
   * Shared videogen wall catalog — same rows for guest and signed-in users.
   * Does not scope by org/project (unlike tenant GET /templates).
   */
  async listSharedVideoCatalog(query: {
    q?: string
    page?: number
    pageSize?: number
    category?: string
  }): Promise<VideoTemplateCatalogResponse> {
    const rawCategory = query.category?.trim()
    const category =
      !rawCategory || rawCategory === ''
        ? VIDEOGEN_WALL_DEFAULT_CATEGORY_ID
        : rawCategory
    if (!isVideogenWallCategoryId(category)) {
      throw AppError.validation('视频模板类目无效')
    }
    // All current system video rows belong to the single wall category.
    const page = await this.listPublicSystem({
      q: query.q,
      page: query.page,
      pageSize: query.pageSize,
      kind: 'video',
    })
    return {
      items: page.items,
      categories: [...VIDEOGEN_WALL_CATEGORIES],
      page: page.page,
      pageSize: page.pageSize,
      total: page.total,
    }
  }

  async getPublicSystem(id: string): Promise<Template> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    const [row] = await this.db
      .select()
      .from(templates)
      .where(and(eq(templates.id, id), eq(templates.origin, 'system')))
      .limit(1)
    if (!row) throw AppError.notFound('模板不存在')
    return this.present(row)
  }

  /** Stored object key for a system template preview. Signed URLs are not fetched. */
  async systemVideoObjectKey(id: string): Promise<string> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    const [row] = await this.db
      .select({ previewVideoUrl: templates.previewVideoUrl })
      .from(templates)
      .where(and(eq(templates.id, id), eq(templates.origin, 'system')))
      .limit(1)
    if (!row) throw AppError.notFound('模板不存在')
    const key = unsignedObjectKeyFromMediaUrl(this.mediaBase, row.previewVideoUrl)
    if (!key) throw AppError.validation('模板视频不在对象存储中，无法裁剪')
    return key
  }

  async list(
    auth: AuthContext,
    query: {
      q?: string
      page?: number
      pageSize?: number
      kind?: string
      origin?: string
    },
  ): Promise<Page<Template>> {
    return this.hotRead(
      auth,
      {
        op: 'list',
        q: query.q?.trim() ?? '',
        kind: query.kind ?? '',
        origin: query.origin ?? '',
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
      origin?: string
    },
  ): Promise<Page<Template>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))

    let rows = await this.db
      .select()
      .from(templates)
      .where(
        and(
          eq(templates.orgId, auth.orgId),
          eq(templates.projectId, auth.projectId),
        ),
      )
      .orderBy(desc(templates.updatedAt))

    if (query.kind) rows = rows.filter((r) => r.kind === query.kind)
    if (query.origin === 'system' || query.origin === 'user') {
      rows = rows.filter((r) => r.origin === query.origin)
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

    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    return {
      items: await Promise.all(slice.map((row) => this.present(row))),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }

  async get(auth: AuthContext, id: string): Promise<Template> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    const template = await this.hotRead<Template | null>(
      auth,
      { op: 'get', id },
      () => this.loadOne(auth, id),
      true,
    )
    if (!template) throw AppError.notFound('模板不存在')
    return template
  }

  private async loadOne(
    auth: AuthContext,
    id: string,
  ): Promise<Template | null> {
    const [row] = await this.db
      .select()
      .from(templates)
      .where(
        and(
          eq(templates.id, id),
          eq(templates.orgId, auth.orgId),
          eq(templates.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) return null
    return this.present(row)
  }

  async create(
    auth: AuthContext,
    body: CreateTemplateRequest,
  ): Promise<Template> {
    if (!body.title?.trim()) throw AppError.validation('请填写标题')
    if (!body.kind) throw AppError.validation('缺少类型')
    if (!body.moduleId) throw AppError.validation('缺少模块 ID')

    const id = newId('tpl')
    const now = new Date()
    await this.db.insert(templates).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      title: body.title.trim(),
      kind: body.kind,
      moduleId: body.moduleId,
      featureId: body.featureId ?? null,
      thumbUrl: body.thumbUrl ?? null,
      previewVideoUrl: body.previewVideoUrl ?? null,
      tags: body.tags ?? [],
      visibility: 'project',
      origin: 'user',
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    const dto = await this.get(auth, id)
    await this.search.upsert(auth.orgId, CATALOG_TYPE, {
      id,
      text: [dto.title, dto.moduleId, dto.featureId ?? '', dto.kind],
      tags: dto.tags,
      updatedAt: dto.updatedAt,
      projectId: auth.projectId,
    })
    await this.dropHot(auth)
    return dto
  }
}

function toDto(row: typeof templates.$inferSelect): Template {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind as Template['kind'],
    moduleId: row.moduleId,
    featureId: row.featureId,
    thumbUrl: row.thumbUrl,
    previewVideoUrl: row.previewVideoUrl,
    origin: row.origin === 'system' ? 'system' : 'user',
    tags: row.tags ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
