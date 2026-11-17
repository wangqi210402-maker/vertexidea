import { and, asc, count, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm'
import {
  libraryCategories,
  libraryGarmentMedia,
  libraryGarments,
  libraryModelSlots,
  libraryModels,
  librarySceneMedia,
  libraryScenes,
} from '@vertexidea/db'
import {
  isLibraryCategoryKind,
  isLibraryGarmentMediaRole,
  isLibraryModelSlotRole,
  isLibrarySceneMediaRole,
  type CreateLibraryCategoryRequest,
  type CreateLibraryGarmentRequest,
  type CreateLibraryModelRequest,
  type CreateLibrarySceneRequest,
  type LibraryCategory,
  type LibraryCategoryKind,
  type LibraryCategoryListResponse,
  type LibraryGarmentDetail,
  type LibraryGarmentListResponse,
  type LibraryGarmentMedia,
  type LibraryGarmentSummary,
  type LibraryListQuery,
  type LibraryModelDetail,
  type LibraryModelListResponse,
  type LibraryModelSlot,
  type LibraryModelSummary,
  type LibrarySceneDetail,
  type LibrarySceneListResponse,
  type LibrarySceneMedia,
  type LibrarySceneSummary,
  type RegisterLibraryGarmentMediaListRequest,
  type RegisterLibraryGarmentMediaRequest,
  type RegisterLibraryModelSlotRequest,
  type RegisterLibraryModelSlotsRequest,
  type RegisterLibrarySceneMediaListRequest,
  type RegisterLibrarySceneMediaRequest,
  type UpdateLibraryCategoryRequest,
  type UpdateLibraryGarmentRequest,
  type UpdateLibraryModelRequest,
  type UpdateLibrarySceneRequest,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { resolveStillImageThumb } from '../../infra/image-thumb.js'
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import type { AuthContext } from '../identity/auth-service.js'
import { assertTenantObjectKey } from '../catalog/upload-service.js'
import {
  collectLibraryModelObjectKeys,
  libraryModelAccess,
} from './library-model-delete.js'

function normalizePage(query: LibraryListQuery | undefined) {
  const page = Math.max(1, Number(query?.page) || DEFAULT_PAGE)
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(query?.pageSize) || DEFAULT_PAGE_SIZE),
  )
  return { page, pageSize }
}

function optionalText(
  value: unknown,
  max: number,
  field: string,
): string | null {
  if (value == null) return null
  const text = String(value).trim()
  if (!text) return null
  if (text.length > max) throw AppError.validation(`${field} too long`)
  return text
}

export class LibraryService {
  constructor(
    private readonly db: Db,
    private readonly objects: ObjectStorePort,
    private readonly signedTtlSec: number,
    private readonly hot: ReadCache,
  ) {}

  private hotRead<T>(
    auth: AuthContext,
    variant: unknown,
    load: () => Promise<T>,
    negative = false,
    perUser = false,
  ): Promise<T> {
    return this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: perUser ? auth.userId : undefined,
      resource: HotResource.library,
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
      resource: HotResource.library,
    })
  }

  // --- Categories ------------------------------------------------------------

  async listCategories(
    auth: AuthContext,
    kind: LibraryCategoryKind,
  ): Promise<LibraryCategoryListResponse> {
    return this.hotRead(auth, { op: 'categories', kind }, () =>
      this.listCategoriesCold(auth, kind),
    )
  }

  private async listCategoriesCold(
    auth: AuthContext,
    kind: LibraryCategoryKind,
  ): Promise<LibraryCategoryListResponse> {
    const rows = await this.db
      .select()
      .from(libraryCategories)
      .where(
        and(
          eq(libraryCategories.orgId, auth.orgId),
          eq(libraryCategories.projectId, auth.projectId),
          eq(libraryCategories.kind, kind),
        ),
      )
      .orderBy(asc(libraryCategories.sortOrder), asc(libraryCategories.name))

    const items = await Promise.all(
      rows.map(async (row) => this.toCategoryDto(auth, row)),
    )
    return { items }
  }

  async createCategory(
    auth: AuthContext,
    body: CreateLibraryCategoryRequest,
  ): Promise<LibraryCategory> {
    const kind = String(body?.kind ?? '').trim()
    if (!isLibraryCategoryKind(kind)) {
      throw AppError.validation('分类类型无效')
    }
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 128) throw AppError.validation('名称过长')
    await this.assertCategoryNameFree(auth, kind, name)

    const now = new Date()
    const id = newId('lbc')
    const sortOrder =
      body.sortOrder != null && Number.isFinite(Number(body.sortOrder))
        ? Number(body.sortOrder)
        : 0
    await this.db.insert(libraryCategories).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      kind,
      name,
      sortOrder,
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    return this.getCategory(auth, id)
  }

  async updateCategory(
    auth: AuthContext,
    id: string,
    body: UpdateLibraryCategoryRequest,
  ): Promise<LibraryCategory> {
    const row = await this.requireCategory(auth, id)
    const patch: Partial<typeof libraryCategories.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 128) throw AppError.validation('名称过长')
      if (name !== row.name) {
        await this.assertCategoryNameFree(
          auth,
          row.kind as LibraryCategoryKind,
          name,
        )
      }
      patch.name = name
    }
    if (body.sortOrder !== undefined) {
      if (!Number.isFinite(Number(body.sortOrder))) {
        throw AppError.validation('排序值无效')
      }
      patch.sortOrder = Number(body.sortOrder)
    }
    await this.db
      .update(libraryCategories)
      .set(patch)
      .where(eq(libraryCategories.id, id))
    await this.dropHot(auth)
    return this.getCategory(auth, id)
  }

  async deleteCategory(auth: AuthContext, id: string): Promise<void> {
    await this.requireCategory(auth, id)
    // FK ON DELETE SET NULL clears asset.category_id
    await this.db.delete(libraryCategories).where(eq(libraryCategories.id, id))
    await this.dropHot(auth)
  }

  async getCategory(auth: AuthContext, id: string): Promise<LibraryCategory> {
    const row = await this.requireCategory(auth, id)
    return this.toCategoryDto(auth, row)
  }

  // --- Models ----------------------------------------------------------------

  async listModels(
    auth: AuthContext,
    query: LibraryListQuery = {},
  ): Promise<LibraryModelListResponse> {
    const key = {
      op: 'models',
      q: query.q ?? null,
      ready: query.ready ?? null,
      categoryId: query.categoryId ?? null,
      uncategorized: query.uncategorized ?? null,
      page: query.page ?? null,
      pageSize: query.pageSize ?? null,
    }
    return this.hotRead(auth, key, () => this.listModelsCold(auth, query), false, true)
  }

  private async listModelsCold(
    auth: AuthContext,
    query: LibraryListQuery,
  ): Promise<LibraryModelListResponse> {
    const { page, pageSize } = normalizePage(query)
    const q = query.q?.trim()
    const filters = [
      eq(libraryModels.orgId, auth.orgId),
      eq(libraryModels.projectId, auth.projectId),
    ]
    if (query.uncategorized) {
      filters.push(isNull(libraryModels.categoryId))
    } else if (query.categoryId?.trim()) {
      filters.push(eq(libraryModels.categoryId, query.categoryId.trim()))
    }
    if (q) {
      const like = `%${q}%`
      filters.push(
        or(
          ilike(libraryModels.name, like),
          ilike(libraryModels.code, like),
        )!,
      )
    }

    const rows = await this.db
      .select()
      .from(libraryModels)
      .where(and(...filters))
      .orderBy(desc(libraryModels.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize)

    const names = await this.categoryNameMap(auth)
    const readyById = await this.modelReadyByIds(
      auth,
      rows.map((r) => r.id),
    )
    const items = await Promise.all(
      rows.map((row) =>
        this.toModelListSummary(
          auth,
          row,
          names,
          readyById.get(row.id) === true,
        ),
      ),
    )

    const filtered =
      query.ready === true
        ? items.filter((m) => m.ready)
        : query.ready === false
          ? items.filter((m) => !m.ready)
          : items

    return { items: filtered }
  }

  async getModel(auth: AuthContext, id: string): Promise<LibraryModelDetail> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    return this.hotRead(
      auth,
      { op: 'model', id },
      () => this.getModelCold(auth, id),
      true,
      true,
    )
  }

  private async getModelCold(
    auth: AuthContext,
    id: string,
  ): Promise<LibraryModelDetail> {
    const row = await this.requireModel(auth, id)
    const slots = await this.loadModelSlots(auth, id)
    const names = await this.categoryNameMap(auth)
    return {
      ...(await this.toModelSummary(auth, row, slots, names)),
      slots,
    }
  }

  async createModel(
    auth: AuthContext,
    body: CreateLibraryModelRequest,
  ): Promise<LibraryModelDetail> {
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 256) throw AppError.validation('名称过长')
    const code = optionalText(body.code, 32, 'code')
    if (code) await this.assertModelCodeFree(auth, code)
    const categoryId = await this.resolveCategoryId(
      auth,
      'model',
      body.categoryId,
    )

    const now = new Date()
    const id = newId('lbm')
    await this.db.insert(libraryModels).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      origin: 'user',
      categoryId,
      code,
      name,
      notes: optionalText(body.notes, 2000, 'notes'),
      hair: optionalText(body.hair, 128, 'hair'),
      vibe: optionalText(body.vibe, 128, 'vibe'),
      suitable: optionalText(body.suitable, 256, 'suitable'),
      coverObjectKey: null,
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    return this.getModel(auth, id)
  }

  async updateModel(
    auth: AuthContext,
    id: string,
    body: UpdateLibraryModelRequest,
  ): Promise<LibraryModelDetail> {
    const row = await this.requireModel(auth, id)
    const patch: Partial<typeof libraryModels.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 256) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.code !== undefined) {
      const code = optionalText(body.code, 32, 'code')
      if (code && code !== row.code) await this.assertModelCodeFree(auth, code)
      patch.code = code
    }
    if (body.notes !== undefined) {
      patch.notes = optionalText(body.notes, 2000, 'notes')
    }
    if (body.hair !== undefined) {
      patch.hair = optionalText(body.hair, 128, 'hair')
    }
    if (body.vibe !== undefined) {
      patch.vibe = optionalText(body.vibe, 128, 'vibe')
    }
    if (body.suitable !== undefined) {
      patch.suitable = optionalText(body.suitable, 256, 'suitable')
    }
    if (body.categoryId !== undefined) {
      patch.categoryId = await this.resolveCategoryId(
        auth,
        'model',
        body.categoryId,
      )
    }
    await this.db
      .update(libraryModels)
      .set(patch)
      .where(eq(libraryModels.id, id))
    await this.dropHot(auth)
    return this.getModel(auth, id)
  }

  async deleteModel(auth: AuthContext, id: string): Promise<void> {
    const row = await this.requireModel(auth, id)
    if (row.origin === 'system') {
      throw AppError.forbidden('内置模特不能删除')
    }
    if (row.userId !== auth.userId) {
      throw AppError.forbidden('只能删除自己的模特')
    }
    const slots = await this.db
      .select({
        objectKey: libraryModelSlots.objectKey,
        thumbObjectKey: libraryModelSlots.thumbObjectKey,
      })
      .from(libraryModelSlots)
      .where(
        and(
          eq(libraryModelSlots.modelId, id),
          eq(libraryModelSlots.orgId, auth.orgId),
          eq(libraryModelSlots.projectId, auth.projectId),
        ),
      )
    const keys = collectLibraryModelObjectKeys({
      orgId: auth.orgId,
      projectId: auth.projectId,
      coverObjectKey: row.coverObjectKey,
      coverThumbObjectKey: row.coverThumbObjectKey,
      slots,
    })
    await this.db.delete(libraryModels).where(eq(libraryModels.id, id))
    const remove = this.objects.delete?.bind(this.objects)
    if (remove) {
      for (const key of keys) {
        try {
          await remove(key)
        } catch {
          /* object GC is best-effort; the row is already gone */
        }
      }
    }
    await this.dropHot(auth)
  }

  async putModelSlots(
    auth: AuthContext,
    modelId: string,
    body: RegisterLibraryModelSlotsRequest | RegisterLibraryModelSlotRequest,
  ): Promise<LibraryModelDetail> {
    await this.requireModel(auth, modelId)
    const items: RegisterLibraryModelSlotRequest[] = Array.isArray(
      (body as RegisterLibraryModelSlotsRequest).slots,
    )
      ? (body as RegisterLibraryModelSlotsRequest).slots
      : [body as RegisterLibraryModelSlotRequest]
    if (items.length < 1) throw AppError.validation('请添加槽位')

    const prefix = `${auth.orgId}/${auth.projectId}/library/models/${modelId}/`
    const prepared: Array<{
      id: string
      role: string
      objectKey: string
      thumbObjectKey: string | null
      sortOrder: number
    }> = []

    for (const raw of items) {
      const role = String(raw.role ?? '').trim()
      if (!isLibraryModelSlotRole(role)) {
        throw AppError.validation('模特槽位角色无效')
      }
      const objectKey = String(raw.objectKey ?? '').trim()
      if (!objectKey) throw AppError.validation('缺少对象键')
      assertTenantObjectKey(auth, objectKey)
      if (!objectKey.startsWith(prefix)) {
        throw AppError.forbidden('对象键超出资料库模特范围')
      }
      const claimedThumb =
        raw.thumbObjectKey != null && String(raw.thumbObjectKey).trim()
          ? String(raw.thumbObjectKey).trim()
          : null
      if (claimedThumb && claimedThumb !== objectKey) {
        assertTenantObjectKey(auth, claimedThumb)
      }
      const thumbObjectKey = await resolveStillImageThumb(
        this.objects,
        objectKey,
        claimedThumb,
      )
      const slotId = String(raw.id ?? '').trim() || newId('lbs')
      const sortOrder =
        raw.sortOrder != null && Number.isFinite(Number(raw.sortOrder))
          ? Number(raw.sortOrder)
          : role === 'identity'
            ? 0
            : role === 'fullbody'
              ? 1
              : 10
      prepared.push({ id: slotId, role, objectKey, thumbObjectKey, sortOrder })
    }

    // Whole-set replace so angle edits do not leave orphan extras.
    await this.db
      .delete(libraryModelSlots)
      .where(eq(libraryModelSlots.modelId, modelId))

    for (const row of prepared) {
      await this.db.insert(libraryModelSlots).values({
        id: row.id,
        modelId,
        orgId: auth.orgId,
        projectId: auth.projectId,
        role: row.role,
        objectKey: row.objectKey,
        thumbObjectKey: row.thumbObjectKey,
        sortOrder: row.sortOrder,
        createdAt: new Date(),
      })
    }

    await this.refreshModelCover(modelId)
    await this.dropHot(auth)
    return this.getModel(auth, modelId)
  }

  // --- Garments --------------------------------------------------------------

  async listGarments(
    auth: AuthContext,
    query: LibraryListQuery = {},
  ): Promise<LibraryGarmentListResponse> {
    const key = {
      op: 'garments',
      q: query.q ?? null,
      ready: query.ready ?? null,
      categoryId: query.categoryId ?? null,
      uncategorized: query.uncategorized ?? null,
      page: query.page ?? null,
      pageSize: query.pageSize ?? null,
    }
    return this.hotRead(auth, key, () => this.listGarmentsCold(auth, query))
  }

  private async listGarmentsCold(
    auth: AuthContext,
    query: LibraryListQuery,
  ): Promise<LibraryGarmentListResponse> {
    const { page, pageSize } = normalizePage(query)
    const q = query.q?.trim()
    const filters = [
      eq(libraryGarments.orgId, auth.orgId),
      eq(libraryGarments.projectId, auth.projectId),
    ]
    if (query.uncategorized) {
      filters.push(isNull(libraryGarments.categoryId))
    } else if (query.categoryId?.trim()) {
      filters.push(eq(libraryGarments.categoryId, query.categoryId.trim()))
    }
    if (q) {
      filters.push(ilike(libraryGarments.name, `%${q}%`))
    }

    const rows = await this.db
      .select()
      .from(libraryGarments)
      .where(and(...filters))
      .orderBy(desc(libraryGarments.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize)

    const names = await this.categoryNameMap(auth)
    const readyById = await this.garmentReadyByIds(
      auth,
      rows.map((r) => r.id),
    )
    const items = await Promise.all(
      rows.map((row) =>
        this.toGarmentListSummary(row, names, readyById.get(row.id) === true),
      ),
    )

    const filtered =
      query.ready === true
        ? items.filter((g) => g.ready)
        : query.ready === false
          ? items.filter((g) => !g.ready)
          : items

    return { items: filtered }
  }

  async getGarment(
    auth: AuthContext,
    id: string,
  ): Promise<LibraryGarmentDetail> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    return this.hotRead(
      auth,
      { op: 'garment', id },
      () => this.getGarmentCold(auth, id),
      true,
    )
  }

  private async getGarmentCold(
    auth: AuthContext,
    id: string,
  ): Promise<LibraryGarmentDetail> {
    const row = await this.requireGarment(auth, id)
    const media = await this.loadGarmentMedia(auth, id)
    const names = await this.categoryNameMap(auth)
    return {
      ...(await this.toGarmentSummary(row, media, names)),
      media,
    }
  }

  async createGarment(
    auth: AuthContext,
    body: CreateLibraryGarmentRequest,
  ): Promise<LibraryGarmentDetail> {
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 256) throw AppError.validation('名称过长')
    const categoryId = await this.resolveCategoryId(
      auth,
      'garment',
      body.categoryId,
    )

    const now = new Date()
    const id = newId('lbg')
    await this.db.insert(libraryGarments).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      categoryId,
      name,
      notes: optionalText(body.notes, 2000, 'notes'),
      color: optionalText(body.color, 64, 'color'),
      style: optionalText(body.style, 128, 'style'),
      hemNote: optionalText(body.hemNote, 256, 'hemNote'),
      coverObjectKey: null,
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    return this.getGarment(auth, id)
  }

  async updateGarment(
    auth: AuthContext,
    id: string,
    body: UpdateLibraryGarmentRequest,
  ): Promise<LibraryGarmentDetail> {
    await this.requireGarment(auth, id)
    const patch: Partial<typeof libraryGarments.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 256) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.notes !== undefined) {
      patch.notes = optionalText(body.notes, 2000, 'notes')
    }
    if (body.color !== undefined) {
      patch.color = optionalText(body.color, 64, 'color')
    }
    if (body.style !== undefined) {
      patch.style = optionalText(body.style, 128, 'style')
    }
    if (body.hemNote !== undefined) {
      patch.hemNote = optionalText(body.hemNote, 256, 'hemNote')
    }
    if (body.categoryId !== undefined) {
      patch.categoryId = await this.resolveCategoryId(
        auth,
        'garment',
        body.categoryId,
      )
    }
    await this.db
      .update(libraryGarments)
      .set(patch)
      .where(eq(libraryGarments.id, id))
    await this.dropHot(auth)
    return this.getGarment(auth, id)
  }

  async deleteGarment(auth: AuthContext, id: string): Promise<void> {
    await this.requireGarment(auth, id)
    await this.db.delete(libraryGarments).where(eq(libraryGarments.id, id))
    await this.dropHot(auth)
  }

  async putGarmentMedia(
    auth: AuthContext,
    garmentId: string,
    body:
      | RegisterLibraryGarmentMediaListRequest
      | RegisterLibraryGarmentMediaRequest,
  ): Promise<LibraryGarmentDetail> {
    await this.requireGarment(auth, garmentId)
    const items: RegisterLibraryGarmentMediaRequest[] = Array.isArray(
      (body as RegisterLibraryGarmentMediaListRequest).media,
    )
      ? (body as RegisterLibraryGarmentMediaListRequest).media
      : [body as RegisterLibraryGarmentMediaRequest]
    if (items.length < 1) throw AppError.validation('请添加媒体')

    const prefix = `${auth.orgId}/${auth.projectId}/library/garments/${garmentId}/`
    const prepared: Array<{
      id: string
      role: string
      objectKey: string
      thumbObjectKey: string | null
      sortOrder: number
    }> = []

    for (const raw of items) {
      const role = String(raw.role ?? '').trim()
      if (!isLibraryGarmentMediaRole(role)) {
        throw AppError.validation('服装媒体角色无效')
      }
      const objectKey = String(raw.objectKey ?? '').trim()
      if (!objectKey) throw AppError.validation('缺少对象键')
      assertTenantObjectKey(auth, objectKey)
      if (!objectKey.startsWith(prefix)) {
        throw AppError.forbidden('对象键超出资料库服装范围')
      }
      const claimedThumb =
        raw.thumbObjectKey != null && String(raw.thumbObjectKey).trim()
          ? String(raw.thumbObjectKey).trim()
          : null
      if (claimedThumb && claimedThumb !== objectKey) {
        assertTenantObjectKey(auth, claimedThumb)
      }
      const thumbObjectKey = await resolveStillImageThumb(
        this.objects,
        objectKey,
        claimedThumb,
      )
      const mediaId = String(raw.id ?? '').trim() || newId('lgm')
      const sortOrder =
        raw.sortOrder != null && Number.isFinite(Number(raw.sortOrder))
          ? Number(raw.sortOrder)
          : role === 'primary'
            ? 0
            : 10
      prepared.push({ id: mediaId, role, objectKey, thumbObjectKey, sortOrder })
    }

    await this.db
      .delete(libraryGarmentMedia)
      .where(eq(libraryGarmentMedia.garmentId, garmentId))

    for (const row of prepared) {
      await this.db.insert(libraryGarmentMedia).values({
        id: row.id,
        garmentId,
        orgId: auth.orgId,
        projectId: auth.projectId,
        role: row.role,
        objectKey: row.objectKey,
        thumbObjectKey: row.thumbObjectKey,
        sortOrder: row.sortOrder,
        createdAt: new Date(),
      })
    }

    await this.refreshGarmentCover(garmentId)
    await this.dropHot(auth)
    return this.getGarment(auth, garmentId)
  }

  // --- Scenes ----------------------------------------------------------------

  async listScenes(
    auth: AuthContext,
    query: LibraryListQuery = {},
  ): Promise<LibrarySceneListResponse> {
    const key = {
      op: 'scenes',
      q: query.q ?? null,
      ready: query.ready ?? null,
      categoryId: query.categoryId ?? null,
      uncategorized: query.uncategorized ?? null,
      page: query.page ?? null,
      pageSize: query.pageSize ?? null,
    }
    return this.hotRead(auth, key, () => this.listScenesCold(auth, query))
  }

  private async listScenesCold(
    auth: AuthContext,
    query: LibraryListQuery,
  ): Promise<LibrarySceneListResponse> {
    const { page, pageSize } = normalizePage(query)
    const q = query.q?.trim()
    const filters = [
      eq(libraryScenes.orgId, auth.orgId),
      eq(libraryScenes.projectId, auth.projectId),
    ]
    if (query.uncategorized) {
      filters.push(isNull(libraryScenes.categoryId))
    } else if (query.categoryId?.trim()) {
      filters.push(eq(libraryScenes.categoryId, query.categoryId.trim()))
    }
    if (q) {
      filters.push(ilike(libraryScenes.name, `%${q}%`))
    }

    const rows = await this.db
      .select()
      .from(libraryScenes)
      .where(and(...filters))
      .orderBy(desc(libraryScenes.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize)

    const names = await this.categoryNameMap(auth)
    const readyById = await this.sceneReadyByIds(
      auth,
      rows.map((r) => r.id),
    )
    const items = await Promise.all(
      rows.map((row) =>
        this.toSceneListSummary(row, names, readyById.get(row.id) === true),
      ),
    )

    const filtered =
      query.ready === true
        ? items.filter((s) => s.ready)
        : query.ready === false
          ? items.filter((s) => !s.ready)
          : items

    return { items: filtered }
  }

  async getScene(auth: AuthContext, id: string): Promise<LibrarySceneDetail> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    return this.hotRead(
      auth,
      { op: 'scene', id },
      () => this.getSceneCold(auth, id),
      true,
    )
  }

  private async getSceneCold(
    auth: AuthContext,
    id: string,
  ): Promise<LibrarySceneDetail> {
    const row = await this.requireScene(auth, id)
    const media = await this.loadSceneMedia(auth, id)
    const names = await this.categoryNameMap(auth)
    return {
      ...(await this.toSceneSummary(row, media, names)),
      media,
    }
  }

  async createScene(
    auth: AuthContext,
    body: CreateLibrarySceneRequest,
  ): Promise<LibrarySceneDetail> {
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 256) throw AppError.validation('名称过长')
    const categoryId = await this.resolveCategoryId(
      auth,
      'scene',
      body.categoryId,
    )

    const now = new Date()
    const id = newId('lsc')
    await this.db.insert(libraryScenes).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      categoryId,
      name,
      notes: optionalText(body.notes, 2000, 'notes'),
      coverObjectKey: null,
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    return this.getScene(auth, id)
  }

  async updateScene(
    auth: AuthContext,
    id: string,
    body: UpdateLibrarySceneRequest,
  ): Promise<LibrarySceneDetail> {
    await this.requireScene(auth, id)
    const patch: Partial<typeof libraryScenes.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 256) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.notes !== undefined) {
      patch.notes = optionalText(body.notes, 2000, 'notes')
    }
    if (body.categoryId !== undefined) {
      patch.categoryId = await this.resolveCategoryId(
        auth,
        'scene',
        body.categoryId,
      )
    }
    await this.db
      .update(libraryScenes)
      .set(patch)
      .where(eq(libraryScenes.id, id))
    await this.dropHot(auth)
    return this.getScene(auth, id)
  }

  async deleteScene(auth: AuthContext, id: string): Promise<void> {
    await this.requireScene(auth, id)
    await this.db.delete(libraryScenes).where(eq(libraryScenes.id, id))
    await this.dropHot(auth)
  }

  async putSceneMedia(
    auth: AuthContext,
    sceneId: string,
    body:
      | RegisterLibrarySceneMediaListRequest
      | RegisterLibrarySceneMediaRequest,
  ): Promise<LibrarySceneDetail> {
    await this.requireScene(auth, sceneId)
    const items: RegisterLibrarySceneMediaRequest[] = Array.isArray(
      (body as RegisterLibrarySceneMediaListRequest).media,
    )
      ? (body as RegisterLibrarySceneMediaListRequest).media
      : [body as RegisterLibrarySceneMediaRequest]
    if (items.length < 1) throw AppError.validation('请添加媒体')

    const prefix = `${auth.orgId}/${auth.projectId}/library/scenes/${sceneId}/`
    const prepared: Array<{
      id: string
      role: string
      objectKey: string
      thumbObjectKey: string | null
      sortOrder: number
    }> = []

    for (const raw of items) {
      const role = String(raw.role ?? '').trim()
      if (!isLibrarySceneMediaRole(role)) {
        throw AppError.validation('场景媒体角色无效')
      }
      const objectKey = String(raw.objectKey ?? '').trim()
      if (!objectKey) throw AppError.validation('缺少对象键')
      assertTenantObjectKey(auth, objectKey)
      if (!objectKey.startsWith(prefix)) {
        throw AppError.forbidden('对象键超出资料库场景范围')
      }
      const claimedThumb =
        raw.thumbObjectKey != null && String(raw.thumbObjectKey).trim()
          ? String(raw.thumbObjectKey).trim()
          : null
      if (claimedThumb && claimedThumb !== objectKey) {
        assertTenantObjectKey(auth, claimedThumb)
      }
      const thumbObjectKey = await resolveStillImageThumb(
        this.objects,
        objectKey,
        claimedThumb,
      )
      const mediaId = String(raw.id ?? '').trim() || newId('lsm')
      const sortOrder =
        raw.sortOrder != null && Number.isFinite(Number(raw.sortOrder))
          ? Number(raw.sortOrder)
          : role === 'primary'
            ? 0
            : 10
      prepared.push({ id: mediaId, role, objectKey, thumbObjectKey, sortOrder })
    }

    await this.db
      .delete(librarySceneMedia)
      .where(eq(librarySceneMedia.sceneId, sceneId))

    for (const row of prepared) {
      await this.db.insert(librarySceneMedia).values({
        id: row.id,
        sceneId,
        orgId: auth.orgId,
        projectId: auth.projectId,
        role: row.role,
        objectKey: row.objectKey,
        thumbObjectKey: row.thumbObjectKey,
        sortOrder: row.sortOrder,
        createdAt: new Date(),
      })
    }

    await this.refreshSceneCover(sceneId)
    await this.dropHot(auth)
    return this.getScene(auth, sceneId)
  }

  // --- helpers ---------------------------------------------------------------

  private async assertModelCodeFree(
    auth: AuthContext,
    code: string,
  ): Promise<void> {
    const [hit] = await this.db
      .select({ id: libraryModels.id })
      .from(libraryModels)
      .where(
        and(
          eq(libraryModels.orgId, auth.orgId),
          eq(libraryModels.projectId, auth.projectId),
          eq(libraryModels.code, code),
        ),
      )
      .limit(1)
    if (hit) throw AppError.conflict(`模特编号 ${code} 已存在`)
  }

  private async assertCategoryNameFree(
    auth: AuthContext,
    kind: LibraryCategoryKind,
    name: string,
  ): Promise<void> {
    const [hit] = await this.db
      .select({ id: libraryCategories.id })
      .from(libraryCategories)
      .where(
        and(
          eq(libraryCategories.orgId, auth.orgId),
          eq(libraryCategories.projectId, auth.projectId),
          eq(libraryCategories.kind, kind),
          eq(libraryCategories.name, name),
        ),
      )
      .limit(1)
    if (hit) throw AppError.conflict(`分类「${name}」已存在`)
  }

  private async requireCategory(
    auth: AuthContext,
    id: string,
  ): Promise<typeof libraryCategories.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(libraryCategories)
      .where(
        and(
          eq(libraryCategories.id, id),
          eq(libraryCategories.orgId, auth.orgId),
          eq(libraryCategories.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('分类不存在')
    return row
  }

  /** null/empty clears; otherwise must exist, same tenant, matching kind. */
  private async resolveCategoryId(
    auth: AuthContext,
    kind: LibraryCategoryKind,
    raw: string | null | undefined,
  ): Promise<string | null> {
    if (raw == null) return null
    const id = String(raw).trim()
    if (!id) return null
    const row = await this.requireCategory(auth, id)
    if (row.kind !== kind) {
      throw AppError.validation('分类类型不匹配')
    }
    return row.id
  }

  private async categoryNameMap(
    auth: AuthContext,
  ): Promise<Map<string, string>> {
    const rows = await this.db
      .select({
        id: libraryCategories.id,
        name: libraryCategories.name,
      })
      .from(libraryCategories)
      .where(
        and(
          eq(libraryCategories.orgId, auth.orgId),
          eq(libraryCategories.projectId, auth.projectId),
        ),
      )
    return new Map(rows.map((r) => [r.id, r.name]))
  }

  private async countCategoryAssets(
    auth: AuthContext,
    kind: LibraryCategoryKind,
    categoryId: string,
  ): Promise<number> {
    if (kind === 'model') {
      const [row] = await this.db
        .select({ n: count() })
        .from(libraryModels)
        .where(
          and(
            eq(libraryModels.orgId, auth.orgId),
            eq(libraryModels.projectId, auth.projectId),
            eq(libraryModels.categoryId, categoryId),
          ),
        )
      return Number(row?.n ?? 0)
    }
    if (kind === 'garment') {
      const [row] = await this.db
        .select({ n: count() })
        .from(libraryGarments)
        .where(
          and(
            eq(libraryGarments.orgId, auth.orgId),
            eq(libraryGarments.projectId, auth.projectId),
            eq(libraryGarments.categoryId, categoryId),
          ),
        )
      return Number(row?.n ?? 0)
    }
    const [row] = await this.db
      .select({ n: count() })
      .from(libraryScenes)
      .where(
        and(
          eq(libraryScenes.orgId, auth.orgId),
          eq(libraryScenes.projectId, auth.projectId),
          eq(libraryScenes.categoryId, categoryId),
        ),
      )
    return Number(row?.n ?? 0)
  }

  private async toCategoryDto(
    auth: AuthContext,
    row: typeof libraryCategories.$inferSelect,
  ): Promise<LibraryCategory> {
    const kind = row.kind as LibraryCategoryKind
    const assetCount = await this.countCategoryAssets(auth, kind, row.id)
    return {
      id: row.id,
      kind,
      name: row.name,
      sortOrder: row.sortOrder,
      assetCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async requireModel(
    auth: AuthContext,
    id: string,
  ): Promise<typeof libraryModels.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(libraryModels)
      .where(
        and(
          eq(libraryModels.id, id),
          eq(libraryModels.orgId, auth.orgId),
          eq(libraryModels.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('模型不存在')
    return row
  }

  private async requireGarment(
    auth: AuthContext,
    id: string,
  ): Promise<typeof libraryGarments.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(libraryGarments)
      .where(
        and(
          eq(libraryGarments.id, id),
          eq(libraryGarments.orgId, auth.orgId),
          eq(libraryGarments.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('服装不存在')
    return row
  }

  private async requireScene(
    auth: AuthContext,
    id: string,
  ): Promise<typeof libraryScenes.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(libraryScenes)
      .where(
        and(
          eq(libraryScenes.id, id),
          eq(libraryScenes.orgId, auth.orgId),
          eq(libraryScenes.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('场景不存在')
    return row
  }

  private async loadModelSlots(
    auth: AuthContext,
    modelId: string,
  ): Promise<LibraryModelSlot[]> {
    const rows = await this.db
      .select()
      .from(libraryModelSlots)
      .where(
        and(
          eq(libraryModelSlots.modelId, modelId),
          eq(libraryModelSlots.orgId, auth.orgId),
          eq(libraryModelSlots.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(libraryModelSlots.sortOrder), asc(libraryModelSlots.createdAt))

    return Promise.all(
      rows.map(async (sc) => {
        const imageUrl = await this.objects.getSignedUrl(
          sc.objectKey,
          this.signedTtlSec,
        )
        const thumbKey = sc.thumbObjectKey?.trim() || ''
        let thumbUrl = imageUrl
        if (thumbKey && thumbKey !== sc.objectKey) {
          try {
            thumbUrl = await this.objects.getSignedUrl(
              thumbKey,
              this.signedTtlSec,
            )
          } catch {
            thumbUrl = imageUrl
          }
        }
        const distinctThumb =
          thumbKey && thumbKey !== sc.objectKey ? thumbKey : null
        return {
          id: sc.id,
          role: sc.role as LibraryModelSlot['role'],
          objectKey: sc.objectKey,
          thumbObjectKey: distinctThumb,
          thumbUrl,
          imageUrl,
          sortOrder: sc.sortOrder,
          seedanceAssetId: sc.seedanceAssetId ?? null,
          seedanceAssetUrl: sc.seedanceAssetUrl ?? null,
          seedanceAssetStatus: sc.seedanceAssetStatus ?? null,
          seedanceSyncedAt: sc.seedanceSyncedAt
            ? sc.seedanceSyncedAt.toISOString()
            : null,
        }
      }),
    )
  }

  private async loadGarmentMedia(
    auth: AuthContext,
    garmentId: string,
  ): Promise<LibraryGarmentMedia[]> {
    const rows = await this.db
      .select()
      .from(libraryGarmentMedia)
      .where(
        and(
          eq(libraryGarmentMedia.garmentId, garmentId),
          eq(libraryGarmentMedia.orgId, auth.orgId),
          eq(libraryGarmentMedia.projectId, auth.projectId),
        ),
      )
      .orderBy(
        asc(libraryGarmentMedia.sortOrder),
        asc(libraryGarmentMedia.createdAt),
      )

    return Promise.all(
      rows.map(async (sc) => {
        const imageUrl = await this.objects.getSignedUrl(
          sc.objectKey,
          this.signedTtlSec,
        )
        const thumbKey = sc.thumbObjectKey?.trim() || ''
        let thumbUrl = imageUrl
        if (thumbKey && thumbKey !== sc.objectKey) {
          try {
            thumbUrl = await this.objects.getSignedUrl(
              thumbKey,
              this.signedTtlSec,
            )
          } catch {
            thumbUrl = imageUrl
          }
        }
        const distinctThumb =
          thumbKey && thumbKey !== sc.objectKey ? thumbKey : null
        return {
          id: sc.id,
          role: sc.role as LibraryGarmentMedia['role'],
          objectKey: sc.objectKey,
          thumbObjectKey: distinctThumb,
          thumbUrl,
          imageUrl,
          sortOrder: sc.sortOrder,
        }
      }),
    )
  }

  private async loadSceneMedia(
    auth: AuthContext,
    sceneId: string,
  ): Promise<LibrarySceneMedia[]> {
    const rows = await this.db
      .select()
      .from(librarySceneMedia)
      .where(
        and(
          eq(librarySceneMedia.sceneId, sceneId),
          eq(librarySceneMedia.orgId, auth.orgId),
          eq(librarySceneMedia.projectId, auth.projectId),
        ),
      )
      .orderBy(
        asc(librarySceneMedia.sortOrder),
        asc(librarySceneMedia.createdAt),
      )

    return Promise.all(
      rows.map(async (sc) => {
        const imageUrl = await this.objects.getSignedUrl(
          sc.objectKey,
          this.signedTtlSec,
        )
        const thumbKey = sc.thumbObjectKey?.trim() || ''
        let thumbUrl = imageUrl
        if (thumbKey && thumbKey !== sc.objectKey) {
          try {
            thumbUrl = await this.objects.getSignedUrl(
              thumbKey,
              this.signedTtlSec,
            )
          } catch {
            thumbUrl = imageUrl
          }
        }
        const distinctThumb =
          thumbKey && thumbKey !== sc.objectKey ? thumbKey : null
        return {
          id: sc.id,
          role: sc.role as LibrarySceneMedia['role'],
          objectKey: sc.objectKey,
          thumbObjectKey: distinctThumb,
          thumbUrl,
          imageUrl,
          sortOrder: sc.sortOrder,
        }
      }),
    )
  }

  private async signLibraryCover(opts: {
    coverObjectKey: string | null | undefined
    coverThumbObjectKey: string | null | undefined
  }): Promise<{
    coverUrl: string | null
    coverFullUrl: string | null
    coverObjectKey: string | null
    coverThumbObjectKey: string | null
  }> {
    const coverObjectKey = opts.coverObjectKey?.trim() || null
    const rawThumb = opts.coverThumbObjectKey?.trim() || null
    const coverThumbObjectKey =
      rawThumb && rawThumb !== coverObjectKey ? rawThumb : null
    const gridKey = coverThumbObjectKey || coverObjectKey
    const coverUrl = gridKey
      ? await this.objects.getSignedUrl(gridKey, this.signedTtlSec)
      : null
    const coverFullUrl =
      coverObjectKey && coverThumbObjectKey
        ? await this.objects.getSignedUrl(coverObjectKey, this.signedTtlSec)
        : coverUrl
    return {
      coverUrl,
      coverFullUrl,
      coverObjectKey,
      coverThumbObjectKey,
    }
  }

  /** List path: sign cover thumb (+ original for lightbox) — never load every slot. */
  private async toModelListSummary(
    auth: AuthContext,
    row: typeof libraryModels.$inferSelect,
    names: Map<string, string>,
    ready: boolean,
  ): Promise<LibraryModelSummary> {
    const covers = await this.signLibraryCover({
      coverObjectKey: row.coverObjectKey,
      coverThumbObjectKey: row.coverThumbObjectKey,
    })
    const categoryId = row.categoryId ?? null
    const access = libraryModelAccess(row, auth.userId)
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      notes: row.notes,
      hair: row.hair,
      vibe: row.vibe,
      suitable: row.suitable,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      origin: access.origin,
      deletable: access.deletable,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async toGarmentListSummary(
    row: typeof libraryGarments.$inferSelect,
    names: Map<string, string>,
    ready: boolean,
  ): Promise<LibraryGarmentSummary> {
    const covers = await this.signLibraryCover({
      coverObjectKey: row.coverObjectKey,
      coverThumbObjectKey: row.coverThumbObjectKey,
    })
    const categoryId = row.categoryId ?? null
    return {
      id: row.id,
      name: row.name,
      notes: row.notes,
      color: row.color,
      style: row.style,
      hemNote: row.hemNote,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async toSceneListSummary(
    row: typeof libraryScenes.$inferSelect,
    names: Map<string, string>,
    ready: boolean,
  ): Promise<LibrarySceneSummary> {
    const covers = await this.signLibraryCover({
      coverObjectKey: row.coverObjectKey,
      coverThumbObjectKey: row.coverThumbObjectKey,
    })
    const categoryId = row.categoryId ?? null
    return {
      id: row.id,
      name: row.name,
      notes: row.notes,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async modelReadyByIds(
    auth: AuthContext,
    ids: string[],
  ): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>()
    if (ids.length === 0) return out
    const rows = await this.db
      .select({
        modelId: libraryModelSlots.modelId,
        role: libraryModelSlots.role,
      })
      .from(libraryModelSlots)
      .where(
        and(
          inArray(libraryModelSlots.modelId, ids),
          eq(libraryModelSlots.orgId, auth.orgId),
          eq(libraryModelSlots.projectId, auth.projectId),
        ),
      )
    const roles = new Map<string, Set<string>>()
    for (const r of rows) {
      let set = roles.get(r.modelId)
      if (!set) {
        set = new Set()
        roles.set(r.modelId, set)
      }
      set.add(r.role)
    }
    for (const id of ids) {
      const set = roles.get(id)
      out.set(
        id,
        Boolean(set && set.size > 0),
      )
    }
    return out
  }

  private async garmentReadyByIds(
    auth: AuthContext,
    ids: string[],
  ): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>()
    if (ids.length === 0) return out
    const rows = await this.db
      .select({ garmentId: libraryGarmentMedia.garmentId })
      .from(libraryGarmentMedia)
      .where(
        and(
          inArray(libraryGarmentMedia.garmentId, ids),
          eq(libraryGarmentMedia.orgId, auth.orgId),
          eq(libraryGarmentMedia.projectId, auth.projectId),
          eq(libraryGarmentMedia.role, 'primary'),
        ),
      )
    const ready = new Set(rows.map((r) => r.garmentId))
    for (const id of ids) out.set(id, ready.has(id))
    return out
  }

  private async sceneReadyByIds(
    auth: AuthContext,
    ids: string[],
  ): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>()
    if (ids.length === 0) return out
    const rows = await this.db
      .select({ sceneId: librarySceneMedia.sceneId })
      .from(librarySceneMedia)
      .where(
        and(
          inArray(librarySceneMedia.sceneId, ids),
          eq(librarySceneMedia.orgId, auth.orgId),
          eq(librarySceneMedia.projectId, auth.projectId),
          eq(librarySceneMedia.role, 'primary'),
        ),
      )
    const ready = new Set(rows.map((r) => r.sceneId))
    for (const id of ids) out.set(id, ready.has(id))
    return out
  }

  private async toModelSummary(
    auth: AuthContext,
    row: typeof libraryModels.$inferSelect,
    slots: LibraryModelSlot[],
    names: Map<string, string>,
  ): Promise<LibraryModelSummary> {
    const ready = slots.some(
      (s) =>
        s.role === 'identity' ||
        s.role === 'fullbody' ||
        s.role === 'extra',
    )
    const identity = slots.find((s) => s.role === 'identity')
    const covers = await this.signLibraryCover({
      coverObjectKey:
        row.coverObjectKey?.trim() || identity?.objectKey?.trim() || null,
      coverThumbObjectKey:
        row.coverThumbObjectKey?.trim() ||
        identity?.thumbObjectKey?.trim() ||
        null,
    })
    // Prefer already-signed slot URLs when present (avoids re-sign).
    if (identity?.thumbUrl || identity?.imageUrl) {
      covers.coverUrl = identity.thumbUrl || identity.imageUrl || covers.coverUrl
      covers.coverFullUrl =
        identity.imageUrl || identity.thumbUrl || covers.coverFullUrl
    }
    const categoryId = row.categoryId ?? null
    const access = libraryModelAccess(row, auth.userId)
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      notes: row.notes,
      hair: row.hair,
      vibe: row.vibe,
      suitable: row.suitable,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      origin: access.origin,
      deletable: access.deletable,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async toGarmentSummary(
    row: typeof libraryGarments.$inferSelect,
    media: LibraryGarmentMedia[],
    names: Map<string, string>,
  ): Promise<LibraryGarmentSummary> {
    const primary = media.find((m) => m.role === 'primary')
    const ready = Boolean(primary)
    const covers = await this.signLibraryCover({
      coverObjectKey:
        row.coverObjectKey?.trim() || primary?.objectKey?.trim() || null,
      coverThumbObjectKey:
        row.coverThumbObjectKey?.trim() ||
        primary?.thumbObjectKey?.trim() ||
        null,
    })
    if (primary?.thumbUrl || primary?.imageUrl) {
      covers.coverUrl = primary.thumbUrl || primary.imageUrl || covers.coverUrl
      covers.coverFullUrl =
        primary.imageUrl || primary.thumbUrl || covers.coverFullUrl
    }
    const categoryId = row.categoryId ?? null
    return {
      id: row.id,
      name: row.name,
      notes: row.notes,
      color: row.color,
      style: row.style,
      hemNote: row.hemNote,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async toSceneSummary(
    row: typeof libraryScenes.$inferSelect,
    media: LibrarySceneMedia[],
    names: Map<string, string>,
  ): Promise<LibrarySceneSummary> {
    const primary = media.find((m) => m.role === 'primary')
    const ready = Boolean(primary)
    const covers = await this.signLibraryCover({
      coverObjectKey:
        row.coverObjectKey?.trim() || primary?.objectKey?.trim() || null,
      coverThumbObjectKey:
        row.coverThumbObjectKey?.trim() ||
        primary?.thumbObjectKey?.trim() ||
        null,
    })
    if (primary?.thumbUrl || primary?.imageUrl) {
      covers.coverUrl = primary.thumbUrl || primary.imageUrl || covers.coverUrl
      covers.coverFullUrl =
        primary.imageUrl || primary.thumbUrl || covers.coverFullUrl
    }
    const categoryId = row.categoryId ?? null
    return {
      id: row.id,
      name: row.name,
      notes: row.notes,
      categoryId,
      categoryName: categoryId ? (names.get(categoryId) ?? null) : null,
      ...covers,
      ready,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async refreshModelCover(modelId: string): Promise<void> {
    const [identity] = await this.db
      .select()
      .from(libraryModelSlots)
      .where(
        and(
          eq(libraryModelSlots.modelId, modelId),
          eq(libraryModelSlots.role, 'identity'),
        ),
      )
      .limit(1)
    const coverObjectKey = identity?.objectKey?.trim() || null
    const thumb = identity?.thumbObjectKey?.trim() || null
    const coverThumbObjectKey =
      thumb && coverObjectKey && thumb !== coverObjectKey ? thumb : null
    await this.db
      .update(libraryModels)
      .set({
        coverObjectKey,
        coverThumbObjectKey,
        updatedAt: new Date(),
      })
      .where(eq(libraryModels.id, modelId))
  }

  private async refreshGarmentCover(garmentId: string): Promise<void> {
    const [primary] = await this.db
      .select()
      .from(libraryGarmentMedia)
      .where(
        and(
          eq(libraryGarmentMedia.garmentId, garmentId),
          eq(libraryGarmentMedia.role, 'primary'),
        ),
      )
      .limit(1)
    const coverObjectKey = primary?.objectKey?.trim() || null
    const thumb = primary?.thumbObjectKey?.trim() || null
    const coverThumbObjectKey =
      thumb && coverObjectKey && thumb !== coverObjectKey ? thumb : null
    await this.db
      .update(libraryGarments)
      .set({
        coverObjectKey,
        coverThumbObjectKey,
        updatedAt: new Date(),
      })
      .where(eq(libraryGarments.id, garmentId))
  }

  private async refreshSceneCover(sceneId: string): Promise<void> {
    const [primary] = await this.db
      .select()
      .from(librarySceneMedia)
      .where(
        and(
          eq(librarySceneMedia.sceneId, sceneId),
          eq(librarySceneMedia.role, 'primary'),
        ),
      )
      .limit(1)
    const coverObjectKey = primary?.objectKey?.trim() || null
    const thumb = primary?.thumbObjectKey?.trim() || null
    const coverThumbObjectKey =
      thumb && coverObjectKey && thumb !== coverObjectKey ? thumb : null
    await this.db
      .update(libraryScenes)
      .set({
        coverObjectKey,
        coverThumbObjectKey,
        updatedAt: new Date(),
      })
      .where(eq(libraryScenes.id, sceneId))
  }
}
