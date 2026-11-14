import { eq, and, asc, desc, inArray, sql } from 'drizzle-orm'
import { productAssets, productCategories, products } from '@vertexidea/db'
import type {
  CreateProductRequest,
  DeleteProductsResult,
  Page,
  Product,
  ProductAssetInput,
  ProductCategory,
  ProductDetail,
  ProductDetailAsset,
  UpdateProductAssetRequest,
  UpdateProductRequest,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { RedisEntitySearch } from '../../infra/search-index.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { resolveStillImageThumb } from '../../infra/image-thumb.js'
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import type { AuthContext } from '../identity/auth-service.js'
import { assertTenantObjectKey } from './upload-service.js'

const CATALOG_TYPE = 'products'

export class ProductService {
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
      resource: HotResource.products,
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
      resource: HotResource.products,
    })
  }

  async list(
    auth: AuthContext,
    query: {
      q?: string
      category?: string
      page?: number
      pageSize?: number
    },
  ): Promise<Page<Product>> {
    return this.hotRead(
      auth,
      {
        op: 'list',
        q: query.q?.trim() ?? '',
        category: query.category?.trim() ?? '',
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
      category?: string
      page?: number
      pageSize?: number
    },
  ): Promise<Page<Product>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))
    const q = query.q?.trim() ?? ''
    const category = query.category?.trim() ?? ''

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
    if (category && category !== 'all') {
      filtered = filtered.filter((r) => r.category === category)
    }

    const total = filtered.length
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize)
    const counts = await this.assetCounts(slice.map((r) => r.id))
    const items = await Promise.all(
      slice.map(async (row) =>
        this.toDto(row, counts.get(row.id) ?? 0),
      ),
    )
    return { items, page, pageSize, total, nextCursor: null }
  }

  async get(auth: AuthContext, id: string): Promise<Product> {
    if (!isCacheableId(id)) throw AppError.validation('invalid id')
    const product = await this.hotRead<Product | null>(
      auth,
      { op: 'get', id },
      async () => {
        const detail = await this.loadDetail(auth, id)
        if (!detail) return null
        const { assets: _assets, ...rest } = detail
        return rest
      },
      true,
    )
    if (!product) throw AppError.notFound('Product not found')
    return product
  }

  async getDetail(auth: AuthContext, id: string): Promise<ProductDetail> {
    if (!isCacheableId(id)) throw AppError.validation('invalid id')
    const detail = await this.hotRead<ProductDetail | null>(
      auth,
      { op: 'detail', id },
      () => this.loadDetail(auth, id),
      true,
    )
    if (!detail) throw AppError.notFound('Product not found')
    return detail
  }

  private async loadDetail(
    auth: AuthContext,
    id: string,
  ): Promise<ProductDetail | null> {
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
    if (!row) return null

    const assetRows = await this.db
      .select()
      .from(productAssets)
      .where(eq(productAssets.productId, id))
      .orderBy(asc(productAssets.sortOrder))

    const assets: ProductDetailAsset[] = await Promise.all(
      assetRows.map(async (a) => {
        const url = await this.objects.getSignedUrl(
          a.objectKey,
          this.signedTtlSec,
        )
        const thumbKey = a.thumbObjectKey?.trim() || null
        let thumbUrl: string | null = url
        if (thumbKey) {
          try {
            thumbUrl = await this.objects.getSignedUrl(
              thumbKey,
              this.signedTtlSec,
            )
          } catch {
            thumbUrl = url
          }
        }
        return {
          id: a.id,
          url,
          thumbUrl,
          label: a.label,
          objectKey: a.objectKey,
          thumbObjectKey: thumbKey,
          isPrimary: a.isPrimary,
          angle: a.angle,
          sortOrder: a.sortOrder,
        }
      }),
    )

    const base = await this.toDto(row, assets.length)
    return { ...base, assets }
  }

  async create(
    auth: AuthContext,
    body: CreateProductRequest,
  ): Promise<ProductDetail> {
    if (!body.name?.trim()) throw AppError.validation('name required')
    const now = new Date()
    const id = newId('prd')
    const tags = body.tags ?? []
    const category = body.category?.trim() ?? ''
    const sku = body.sku?.trim() || null
    const assetInputs = normalizeAssets(body.assets)

    for (const asset of assetInputs) {
      assertTenantObjectKey(auth, asset.objectKey)
      if (asset.thumbObjectKey) {
        assertTenantObjectKey(auth, asset.thumbObjectKey)
      }
    }

    const resolvedAssets = await Promise.all(
      assetInputs.map(async (a) => ({
        ...a,
        thumbObjectKey: await resolveStillImageThumb(
          this.objects,
          a.objectKey,
          a.thumbObjectKey,
        ),
      })),
    )

    const primary =
      resolvedAssets.find((a) => a.isPrimary) ?? resolvedAssets[0] ?? null
    const coverObjectKey = primary?.objectKey ?? null
    const coverThumbObjectKey = primary?.thumbObjectKey?.trim() || null

    await this.db.insert(products).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      name: body.name.trim(),
      sku,
      category,
      status: 'draft',
      coverAssetId: body.coverAssetId ?? null,
      coverUrl: null,
      coverObjectKey,
      coverThumbObjectKey,
      tags,
      visibility: 'project',
      createdAt: now,
      updatedAt: now,
    })

    if (resolvedAssets.length > 0) {
      await this.db.insert(productAssets).values(
        resolvedAssets.map((a, i) => ({
          id: newId('pas'),
          productId: id,
          orgId: auth.orgId,
          projectId: auth.projectId,
          objectKey: a.objectKey,
          thumbObjectKey: a.thumbObjectKey?.trim() || null,
          label: a.label.trim() || `素材 ${i + 1}`,
          angle: a.angle ?? null,
          isPrimary: primary ? a.objectKey === primary.objectKey : i === 0,
          sortOrder: a.sortOrder ?? i,
          createdAt: now,
        })),
      )
    }

    await this.dropHot(auth)
    const dto = await this.getDetail(auth, id)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    await this.dropHot(auth)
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
        category:
          body.category !== undefined
            ? body.category?.trim() ?? ''
            : existing.category,
        status: body.status ?? existing.status,
        tags: body.tags ?? existing.tags,
        coverAssetId:
          body.coverAssetId !== undefined
            ? body.coverAssetId
            : existing.coverAssetId,
        updatedAt: now,
      })
      .where(eq(products.id, id))
    await this.dropHot(auth)
    const dto = await this.get(auth, id)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    await this.dropHot(auth)
    return dto
  }

  async addAssets(
    auth: AuthContext,
    productId: string,
    assets: ProductAssetInput[],
  ): Promise<ProductDetail> {
    await this.get(auth, productId)
    const inputs = normalizeAssets(assets)
    if (inputs.length === 0) throw AppError.validation('assets required')
    if (inputs.length > 12) throw AppError.validation('too many assets')
    for (const asset of inputs) {
      assertTenantObjectKey(auth, asset.objectKey)
      if (asset.thumbObjectKey) {
        assertTenantObjectKey(auth, asset.thumbObjectKey)
      }
    }

    const resolvedInputs = await Promise.all(
      inputs.map(async (a) => ({
        ...a,
        thumbObjectKey: await resolveStillImageThumb(
          this.objects,
          a.objectKey,
          a.thumbObjectKey,
        ),
      })),
    )

    const existing = await this.db
      .select()
      .from(productAssets)
      .where(eq(productAssets.productId, productId))
      .orderBy(asc(productAssets.sortOrder))
    const maxSort = existing.reduce(
      (max, row) => Math.max(max, row.sortOrder),
      -1,
    )
    const now = new Date()
    const makePrimary = existing.length === 0

    await this.db.insert(productAssets).values(
      resolvedInputs.map((a, i) => ({
        id: newId('pas'),
        productId,
        orgId: auth.orgId,
        projectId: auth.projectId,
        objectKey: a.objectKey,
        thumbObjectKey: a.thumbObjectKey?.trim() || null,
        label: a.label.trim() || `素材 ${existing.length + i + 1}`,
        angle: a.angle ?? null,
        isPrimary: makePrimary && i === 0,
        sortOrder: a.sortOrder ?? maxSort + 1 + i,
        createdAt: now,
      })),
    )

    if (makePrimary && resolvedInputs[0]) {
      await this.db
        .update(products)
        .set({
          coverObjectKey: resolvedInputs[0].objectKey,
          coverThumbObjectKey: resolvedInputs[0].thumbObjectKey?.trim() || null,
          updatedAt: now,
        })
        .where(eq(products.id, productId))
    } else {
      await this.db
        .update(products)
        .set({ updatedAt: now })
        .where(eq(products.id, productId))
    }

    await this.dropHot(auth)
    const dto = await this.getDetail(auth, productId)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    await this.dropHot(auth)
    return dto
  }

  async updateAsset(
    auth: AuthContext,
    productId: string,
    assetId: string,
    body: UpdateProductAssetRequest,
  ): Promise<ProductDetail> {
    await this.get(auth, productId)
    const [asset] = await this.db
      .select()
      .from(productAssets)
      .where(
        and(
          eq(productAssets.id, assetId),
          eq(productAssets.productId, productId),
          eq(productAssets.orgId, auth.orgId),
          eq(productAssets.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!asset) throw AppError.notFound('Asset not found')

    const now = new Date()
    if (body.label !== undefined) {
      const label = body.label.trim().slice(0, 80)
      if (!label) throw AppError.validation('label required')
      await this.db
        .update(productAssets)
        .set({ label })
        .where(eq(productAssets.id, assetId))
    }

    if (body.isPrimary === true) {
      await this.db
        .update(productAssets)
        .set({ isPrimary: false })
        .where(eq(productAssets.productId, productId))
      await this.db
        .update(productAssets)
        .set({ isPrimary: true })
        .where(eq(productAssets.id, assetId))
      await this.db
        .update(products)
        .set({
          coverObjectKey: asset.objectKey,
          coverThumbObjectKey: asset.thumbObjectKey ?? null,
          updatedAt: now,
        })
        .where(eq(products.id, productId))
    } else {
      await this.db
        .update(products)
        .set({ updatedAt: now })
        .where(eq(products.id, productId))
    }

    await this.dropHot(auth)
    const dto = await this.getDetail(auth, productId)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    await this.dropHot(auth)
    return dto
  }

  async deleteAsset(
    auth: AuthContext,
    productId: string,
    assetId: string,
  ): Promise<ProductDetail> {
    await this.get(auth, productId)
    const rows = await this.db
      .select()
      .from(productAssets)
      .where(eq(productAssets.productId, productId))
      .orderBy(asc(productAssets.sortOrder))
    const asset = rows.find((r) => r.id === assetId)
    if (!asset) throw AppError.notFound('Asset not found')
    if (rows.length <= 1) {
      throw AppError.validation('至少保留一张商品图')
    }

    const remaining = rows.filter((r) => r.id !== assetId)
    const nextCover = asset.isPrimary
      ? remaining[0]!
      : (remaining.find((r) => r.isPrimary) ?? remaining[0]!)

    const now = new Date()
    await this.db.delete(productAssets).where(eq(productAssets.id, assetId))
    if (asset.isPrimary) {
      await this.db
        .update(productAssets)
        .set({ isPrimary: true })
        .where(eq(productAssets.id, nextCover.id))
    }
    await this.db
      .update(products)
      .set({
        coverObjectKey: nextCover.objectKey,
        coverThumbObjectKey: nextCover.thumbObjectKey ?? null,
        updatedAt: now,
      })
      .where(eq(products.id, productId))
    if (asset.thumbObjectKey && this.objects.delete) {
      try {
        await this.objects.delete(asset.thumbObjectKey)
      } catch {
        /* best-effort GC */
      }
    }

    await this.dropHot(auth)
    const dto = await this.getDetail(auth, productId)
    await this.indexProduct(auth.orgId, dto, auth.projectId)
    await this.dropHot(auth)
    return dto
  }

  async listCategories(auth: AuthContext): Promise<ProductCategory[]> {
    return this.hotRead(auth, { op: 'categories' }, () =>
      this.listCategoriesCold(auth),
    )
  }

  private async listCategoriesCold(
    auth: AuthContext,
  ): Promise<ProductCategory[]> {
    const rows = await this.db
      .select()
      .from(productCategories)
      .where(
        and(
          eq(productCategories.orgId, auth.orgId),
          eq(productCategories.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(productCategories.sortOrder), asc(productCategories.name))
    return rows.map(categoryToDto)
  }

  async createCategory(
    auth: AuthContext,
    nameRaw: string,
  ): Promise<ProductCategory> {
    const name = nameRaw.trim()
    if (!name) throw AppError.validation('name required')
    if (name.length > 128) throw AppError.validation('name too long')

    const existing = await this.db
      .select()
      .from(productCategories)
      .where(
        and(
          eq(productCategories.orgId, auth.orgId),
          eq(productCategories.projectId, auth.projectId),
          eq(productCategories.name, name),
        ),
      )
      .limit(1)
    if (existing[0]) return categoryToDto(existing[0])

    const countRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(productCategories)
      .where(
        and(
          eq(productCategories.orgId, auth.orgId),
          eq(productCategories.projectId, auth.projectId),
        ),
      )
    const sortOrder = Number(countRows[0]?.count ?? 0)
    const now = new Date()
    const id = newId('pcat')
    await this.db.insert(productCategories).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      name,
      builtIn: false,
      sortOrder,
      createdAt: now,
      updatedAt: now,
    })
    const [row] = await this.db
      .select()
      .from(productCategories)
      .where(eq(productCategories.id, id))
      .limit(1)
    await this.dropHot(auth)
    return categoryToDto(row!)
  }

  async deleteCategory(auth: AuthContext, id: string): Promise<void> {
    const [row] = await this.db
      .select()
      .from(productCategories)
      .where(
        and(
          eq(productCategories.id, id),
          eq(productCategories.orgId, auth.orgId),
          eq(productCategories.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('Category not found')
    await this.db
      .delete(productCategories)
      .where(eq(productCategories.id, id))
    await this.dropHot(auth)
  }

  async deleteMany(
    auth: AuthContext,
    ids: string[],
  ): Promise<DeleteProductsResult> {
    const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))]
    if (unique.length === 0) throw AppError.validation('ids required')
    if (unique.length > 100) throw AppError.validation('too many ids')

    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.orgId, auth.orgId),
          eq(products.projectId, auth.projectId),
          inArray(products.id, unique),
        ),
      )
    const owned = rows.map((r) => r.id)
    if (owned.length === 0) return { deleted: [] }

    await this.db.delete(products).where(inArray(products.id, owned))
    for (const id of owned) {
      await this.search.remove(auth.orgId, CATALOG_TYPE, id)
    }
    await this.dropHot(auth)
    return { deleted: owned }
  }

  async indexProduct(
    orgId: string,
    product: Product,
    projectId: string,
  ): Promise<void> {
    await this.search.upsert(orgId, CATALOG_TYPE, {
      id: product.id,
      text: [product.name, product.sku ?? '', product.category],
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
    const counts = await this.assetCounts(rows.map((r) => r.id))
    for (const row of rows) {
      await this.indexProduct(
        auth.orgId,
        await this.toDto(row, counts.get(row.id) ?? 0),
        auth.projectId,
      )
    }
    return rows.length
  }

  private async assetCounts(ids: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>()
    if (ids.length === 0) return map
    const rows = await this.db
      .select({
        productId: productAssets.productId,
        count: sql<number>`count(*)::int`,
      })
      .from(productAssets)
      .where(inArray(productAssets.productId, ids))
      .groupBy(productAssets.productId)
    for (const row of rows) {
      map.set(row.productId, Number(row.count) || 0)
    }
    return map
  }

  private async toDto(
    row: typeof products.$inferSelect,
    assetCount: number,
  ): Promise<Product> {
    let coverUrl = row.coverUrl
    const thumbKey = row.coverThumbObjectKey?.trim() || null
    const fullKey = row.coverObjectKey
    const signKey = thumbKey || fullKey
    if (signKey) {
      coverUrl = await this.objects.getSignedUrl(signKey, this.signedTtlSec)
    }
    return {
      id: row.id,
      name: row.name,
      sku: row.sku,
      category: row.category ?? '',
      status: row.status as Product['status'],
      coverAssetId: row.coverAssetId,
      coverUrl,
      coverObjectKey: row.coverObjectKey,
      coverThumbObjectKey: thumbKey,
      assetCount,
      tags: row.tags ?? [],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}

function normalizeAssets(
  assets: ProductAssetInput[] | undefined,
): Array<
  ProductAssetInput & { objectKey: string; label: string; thumbObjectKey: string | null }
> {
  if (!assets?.length) return []
  return assets
    .map((a, i) => ({
      objectKey: String(a.objectKey ?? '').trim(),
      thumbObjectKey: String(a.thumbObjectKey ?? '').trim() || null,
      label: String(a.label ?? '').trim() || `素材 ${i + 1}`,
      angle: a.angle ?? null,
      isPrimary: Boolean(a.isPrimary),
      sortOrder: a.sortOrder ?? i,
    }))
    .filter((a) => a.objectKey.length > 0)
}

function categoryToDto(
  row: typeof productCategories.$inferSelect,
): ProductCategory {
  return {
    id: row.id,
    name: row.name,
    builtIn: row.builtIn,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
