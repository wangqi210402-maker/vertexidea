import { eq, and, desc } from 'drizzle-orm'
import { products } from '@vertexidea/db'
import type {
  CreateProductRequest,
  Page,
  Product,
  UpdateProductRequest,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { RedisEntitySearch } from '../../infra/search-index.js'
import type { AuthContext } from '../identity/auth-service.js'

const CATALOG_TYPE = 'products'

export class ProductService {
  constructor(
    private readonly db: Db,
    private readonly search: RedisEntitySearch,
  ) {}

  async list(
    auth: AuthContext,
    query: { q?: string; page?: number; pageSize?: number },
  ): Promise<Page<Product>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))
    const q = query.q?.trim() ?? ''

    let ids: string[] | null = null
    if (q.length > 0) {
      const hits = await this.search.search(auth.orgId, CATALOG_TYPE, q, {
        limit: 500,
        projectId: auth.projectId,
      })
      ids = hits.map((h) => h.entity.id)
      if (ids.length === 0) {
        return { items: [], page, pageSize, total: 0, nextCursor: null }
      }
    }

    const rows = await this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.orgId, auth.orgId),
          eq(products.projectId, auth.projectId),
        ),
      )
      .orderBy(desc(products.updatedAt))

    let filtered = rows
    if (ids) {
      const set = new Set(ids)
      filtered = rows.filter((r) => set.has(r.id))
      filtered.sort((a, b) => ids!.indexOf(a.id) - ids!.indexOf(b.id))
    }

    const total = filtered.length
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize)
    return {
      items: slice.map(toDto),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }

  async get(auth: AuthContext, id: string): Promise<Product> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, id),
          eq(products.orgId, auth.orgId),
          eq(products.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('Product not found')
    return toDto(row)
  }

  async create(
    auth: AuthContext,
    body: CreateProductRequest,
  ): Promise<Product> {
    if (!body.name?.trim()) throw AppError.validation('name required')
    const now = new Date()
    const id = newId('prd')
    const tags = body.tags ?? []
    await this.db.insert(products).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      name: body.name.trim(),
      sku: body.sku ?? null,
      status: 'draft',
      coverAssetId: body.coverAssetId ?? null,
      coverUrl: null,
      tags,
      visibility: 'project',
      createdAt: now,
      updatedAt: now,
    })
    const dto = await this.get(auth, id)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    return dto
  }

  async update(
    auth: AuthContext,
    id: string,
    body: UpdateProductRequest,
  ): Promise<Product> {
    const existing = await this.get(auth, id)
    const now = new Date()
    await this.db
      .update(products)
      .set({
        name: body.name ?? existing.name,
        sku: body.sku !== undefined ? body.sku : existing.sku,
        status: body.status ?? existing.status,
        tags: body.tags ?? existing.tags,
        coverAssetId:
          body.coverAssetId !== undefined
            ? body.coverAssetId
            : existing.coverAssetId,
        updatedAt: now,
      })
      .where(eq(products.id, id))
    const dto = await this.get(auth, id)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    return dto
  }

  async indexProduct(
    orgId: string,
    product: Product,
    projectId: string,
  ): Promise<void> {
    await this.search.upsert(orgId, CATALOG_TYPE, {
      id: product.id,
      text: [product.name, product.sku ?? ''],
      tags: product.tags,
      boost: product.status === 'active' ? 2 : 0,
      updatedAt: product.updatedAt,
      projectId,
    })
  }

  async reindexProject(auth: AuthContext): Promise<number> {
    const rows = await this.db
      .select()
      .from(products)
      .where(
        and(
          eq(products.orgId, auth.orgId),
          eq(products.projectId, auth.projectId),
        ),
      )
    for (const row of rows) {
      await this.indexProduct(auth.orgId, toDto(row), auth.projectId)
    }
    return rows.length
  }
}

function toDto(row: typeof products.$inferSelect): Product {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    status: row.status as Product['status'],
    coverAssetId: row.coverAssetId,
    coverUrl: row.coverUrl,
    tags: row.tags ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
