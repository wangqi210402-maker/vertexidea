import { and, asc, desc, eq, ilike, inArray, isNull, sql } from 'drizzle-orm'
import {
  detailTemplateCategories,
  detailTemplateImages,
  detailTemplates,
  jobOutputs,
  replicaPacketFiles,
  replicaPackets,
} from '@vertexidea/db'
import {
  DETAIL_TEMPLATE_IMAGE_CAP,
  DETAIL_TEMPLATE_PAGE_MAX,
  detailTemplateFileName,
  detailTemplatePrefix,
  normalizeDetailTemplateCategoryName,
  normalizeDetailTemplateName,
  replicaOriginOf,
  replicaPacketPrefix,
  selectDetailTemplateSources,
  type CreateDetailTemplateFromUploadsRequest,
  type DetailTemplateCatalog,
  type DetailTemplateCategory,
  type DetailTemplateDetail,
  type DetailTemplateList,
  type DetailTemplateSummary,
  type ReplicatePacketView,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { isUniqueViolation } from '../../infra/pg-errors.js'
import { AppError } from '../../http/errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import { assertTenantObjectKey } from '../catalog/upload-service.js'
import { listPacketFiles, requirePacket } from './access.js'
import type { PacketService } from './packet-service.js'

const COPY_CONCURRENCY = 2
const SAVE_STATES = new Set(['reviewing', 'packing', 'packed'])
const REPLACE_STATES = new Set(['learned', 'product_ready', 'failed'])

type CopiedImage = {
  fileName: string
  objectKey: string
  sortIndex: number
  contentType: string
}

export class DetailTemplateService {
  constructor(
    private readonly db: Db,
    private readonly objects: ObjectStorePort,
    private readonly packets: PacketService,
    private readonly signedUrlTtlSec: number,
  ) {}

  async list(
    auth: AuthContext,
    query: { q?: string; category?: string; limit?: number; offset?: number },
  ): Promise<DetailTemplateList> {
    const limit = clampPage(query.limit, 48)
    const offset = clampOffset(query.offset)
    const needle = searchNeedle(query.q)
    const catalog = await this.categories(auth)
    const filters = [
      eq(detailTemplates.orgId, auth.orgId),
      eq(detailTemplates.projectId, auth.projectId),
    ]
    const category = query.category?.trim() ?? ''
    if (category === 'none') filters.push(isNull(detailTemplates.categoryId))
    else if (category) filters.push(eq(detailTemplates.categoryId, category))
    if (needle) filters.push(ilike(detailTemplates.name, `%${needle}%`))
    const where = and(...filters)
    const [counted] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(detailTemplates)
      .where(where)
    const rows = await this.db
      .select()
      .from(detailTemplates)
      .where(where)
      .orderBy(desc(detailTemplates.updatedAt), desc(detailTemplates.id))
      .limit(limit)
      .offset(offset)
    const covers = rows.flatMap((row) =>
      row.coverObjectKey ? [row.coverObjectKey] : [],
    )
    const signed = await this.signAll(covers)
    const names = categoryNameMap(catalog.categories)
    return {
      ...catalog,
      items: rows.map((row) => this.summary(row, signed, names)),
      total: Number(counted?.total ?? 0),
      limit,
      offset,
    }
  }

  async categories(auth: AuthContext): Promise<DetailTemplateCatalog> {
    const rows = await this.db
      .select()
      .from(detailTemplateCategories)
      .where(
        and(
          eq(detailTemplateCategories.orgId, auth.orgId),
          eq(detailTemplateCategories.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(detailTemplateCategories.sortOrder), asc(detailTemplateCategories.name))
    const counts = await this.db
      .select({
        categoryId: detailTemplates.categoryId,
        total: sql<number>`count(*)::int`,
      })
      .from(detailTemplates)
      .where(
        and(
          eq(detailTemplates.orgId, auth.orgId),
          eq(detailTemplates.projectId, auth.projectId),
        ),
      )
      .groupBy(detailTemplates.categoryId)
    const byId = new Map(
      counts.flatMap((row) =>
        row.categoryId ? [[row.categoryId, Number(row.total)] as const] : [],
      ),
    )
    const uncategorizedCount = counts.reduce(
      (sum, row) => (row.categoryId == null ? sum + Number(row.total) : sum),
      0,
    )
    return {
      categories: rows.map((row) => ({
        id: row.id,
        name: row.name,
        templateCount: byId.get(row.id) ?? 0,
      })),
      uncategorizedCount,
    }
  }

  async createCategory(auth: AuthContext, name: string): Promise<DetailTemplateCategory> {
    const title = normalizeDetailTemplateCategoryName(name)
    if (!title) throw AppError.validation('请填写分类名称，最多 32 个字')
    const [top] = await this.db
      .select({ sortOrder: detailTemplateCategories.sortOrder })
      .from(detailTemplateCategories)
      .where(
        and(
          eq(detailTemplateCategories.orgId, auth.orgId),
          eq(detailTemplateCategories.projectId, auth.projectId),
        ),
      )
      .orderBy(desc(detailTemplateCategories.sortOrder))
      .limit(1)
    const now = new Date()
    const id = newId('dtcat')
    try {
      await this.db.insert(detailTemplateCategories).values({
        id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        name: title,
        sortOrder: (top?.sortOrder ?? -1) + 1,
        createdAt: now,
        updatedAt: now,
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.conflict('已有同名分类')
      throw err
    }
    return { id, name: title, templateCount: 0 }
  }

  async renameCategory(
    auth: AuthContext,
    id: string,
    name: string,
  ): Promise<DetailTemplateCategory> {
    const row = await this.requireCategory(auth, id)
    const title = normalizeDetailTemplateCategoryName(name)
    if (!title) throw AppError.validation('请填写分类名称，最多 32 个字')
    try {
      await this.db
        .update(detailTemplateCategories)
        .set({ name: title, updatedAt: new Date() })
        .where(eq(detailTemplateCategories.id, row.id))
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.conflict('已有同名分类')
      throw err
    }
    const [counted] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(detailTemplates)
      .where(eq(detailTemplates.categoryId, row.id))
    return { id: row.id, name: title, templateCount: Number(counted?.total ?? 0) }
  }

  async removeCategory(auth: AuthContext, id: string): Promise<void> {
    const row = await this.requireCategory(auth, id)
    await this.db
      .delete(detailTemplateCategories)
      .where(eq(detailTemplateCategories.id, row.id))
  }

  async get(auth: AuthContext, id: string): Promise<DetailTemplateDetail> {
    const row = await this.requireTemplate(auth, id)
    const images = await this.db
      .select()
      .from(detailTemplateImages)
      .where(eq(detailTemplateImages.templateId, row.id))
      .orderBy(asc(detailTemplateImages.sortIndex))
    const signed = await this.signAll([
      ...images.map((image) => image.objectKey),
      ...(row.coverObjectKey ? [row.coverObjectKey] : []),
    ])
    const names = await this.categoryNames(auth)
    return {
      ...this.summary(row, signed, names),
      images: images.map((image) => ({
        id: image.id,
        fileName: image.fileName,
        sortIndex: image.sortIndex,
        url: signed.get(image.objectKey) ?? null,
      })),
    }
  }

  async update(
    auth: AuthContext,
    id: string,
    patch: { name?: string; categoryId?: string | null },
  ): Promise<DetailTemplateSummary> {
    const row = await this.requireTemplate(auth, id)
    const next: { name?: string; categoryId?: string | null; updatedAt: Date } = {
      updatedAt: new Date(),
    }
    if (patch.name !== undefined) {
      const title = normalizeDetailTemplateName(patch.name)
      if (!title) throw AppError.validation('请填写模板名称')
      next.name = title
    }
    if (patch.categoryId !== undefined) {
      next.categoryId = patch.categoryId
        ? (await this.requireCategory(auth, patch.categoryId)).id
        : null
    }
    if (next.name === undefined && patch.categoryId === undefined) {
      throw AppError.validation('没有要保存的内容')
    }
    await this.db
      .update(detailTemplates)
      .set(next)
      .where(eq(detailTemplates.id, row.id))
    const signed = await this.signAll(row.coverObjectKey ? [row.coverObjectKey] : [])
    const names = await this.categoryNames(auth)
    return this.summary(
      {
        ...row,
        name: next.name ?? row.name,
        categoryId: patch.categoryId !== undefined ? (next.categoryId ?? null) : row.categoryId,
        updatedAt: next.updatedAt,
      },
      signed,
      names,
    )
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    const row = await this.requireTemplate(auth, id)
    const images = await this.db
      .select({ objectKey: detailTemplateImages.objectKey })
      .from(detailTemplateImages)
      .where(eq(detailTemplateImages.templateId, row.id))
    await this.db.delete(detailTemplates).where(eq(detailTemplates.id, row.id))
    await this.deleteKeys(images.map((image) => image.objectKey))
  }

  /**
   * Create a detail template from already-uploaded tenant object keys
   * (SPA Template Center upload). Bytes are copied under detail-templates/.
   */
  async createFromUploads(
    auth: AuthContext,
    body: CreateDetailTemplateFromUploadsRequest,
  ): Promise<DetailTemplateDetail> {
    const title = normalizeDetailTemplateName(body.name)
    if (!title) throw AppError.validation('请填写模板名称')
    const rawImages = Array.isArray(body.images) ? body.images : []
    if (!rawImages.length) throw AppError.validation('请至少上传一张详情图')
    if (rawImages.length > DETAIL_TEMPLATE_IMAGE_CAP) {
      throw AppError.validation(
        `详情图最多上传 ${DETAIL_TEMPLATE_IMAGE_CAP} 张`,
      )
    }

    const seenKeys = new Set<string>()
    const sources: Array<{ fileName: string; objectKey: string; sortIndex: number }> =
      []
    for (const raw of rawImages) {
      const objectKey = String(raw?.objectKey ?? '').trim()
      if (!objectKey) throw AppError.validation('缺少对象键')
      assertTenantObjectKey(auth, objectKey)
      if (seenKeys.has(objectKey)) continue
      seenKeys.add(objectKey)
      const fileName = detailTemplateFileName(
        String(raw?.fileName ?? '').trim() || objectKey,
        sources.length,
      )
      sources.push({
        fileName,
        objectKey,
        sortIndex: sources.length,
      })
    }
    if (!sources.length) throw AppError.validation('请至少上传一张详情图')

    const uniqueNames = uniqueUploadFileNames(sources)
    const categoryId = await this.resolveCategory(auth, {
      categoryId: body.categoryId,
      categoryName: body.categoryName,
    })

    const templateId = newId('dtpl')
    const prefix = detailTemplatePrefix(auth.orgId, auth.projectId, templateId)
    const copied = await this.copyAll(prefix, uniqueNames)
    const now = new Date()
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(detailTemplates).values({
          id: templateId,
          orgId: auth.orgId,
          projectId: auth.projectId,
          userId: auth.userId,
          name: title,
          categoryId,
          sourcePacketId: null,
          coverObjectKey: copied[0]?.objectKey ?? null,
          imageCount: copied.length,
          createdAt: now,
          updatedAt: now,
        })
        await tx.insert(detailTemplateImages).values(
          copied.map((image) => ({
            id: newId('dtimg'),
            templateId,
            orgId: auth.orgId,
            projectId: auth.projectId,
            sortIndex: image.sortIndex,
            fileName: image.fileName,
            objectKey: image.objectKey,
          })),
        )
      })
    } catch (err) {
      await this.deleteKeys(copied.map((image) => image.objectKey))
      throw err
    }
    return this.get(auth, templateId)
  }

  async saveFromPacket(
    auth: AuthContext,
    packetId: string,
    name: string,
    category?: { categoryId?: string | null; categoryName?: string },
  ): Promise<DetailTemplateDetail> {
    const packet = await requirePacket(this.db, auth, packetId)
    if (!SAVE_STATES.has(packet.state)) {
      throw AppError.conflict('请先完成复刻生成，再把详情图存为模板')
    }
    const title = normalizeDetailTemplateName(name)
    if (!title) throw AppError.validation('请填写模板名称')
    const categoryId = await this.resolveCategory(auth, category)
    const files = await listPacketFiles(this.db, packet.id)
    const jobIds = files.flatMap((file) =>
      file.kind === 'image' && file.role === 'detail' && file.jobId ? [file.jobId] : [],
    )
    const outputs = jobIds.length
      ? await this.db
          .select({
            jobId: jobOutputs.jobId,
            objectKey: jobOutputs.objectKey,
          })
          .from(jobOutputs)
          .where(inArray(jobOutputs.jobId, jobIds))
          .orderBy(desc(jobOutputs.createdAt))
      : []
    const selected = selectDetailTemplateSources(files, outputs)
    if (!selected.items.length) throw AppError.validation('没有可保存的详情图')
    if (selected.omitted > 0) {
      throw AppError.validation(
        `详情图有 ${selected.items.length + selected.omitted} 张，模板最多保存 ${DETAIL_TEMPLATE_IMAGE_CAP} 张`,
      )
    }

    const templateId = newId('dtpl')
    const prefix = detailTemplatePrefix(auth.orgId, auth.projectId, templateId)
    const copied = await this.copyAll(prefix, selected.items)
    const now = new Date()
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(detailTemplates).values({
          id: templateId,
          orgId: auth.orgId,
          projectId: auth.projectId,
          userId: auth.userId,
          name: title,
          categoryId,
          sourcePacketId: packet.id,
          coverObjectKey: copied[0]?.objectKey ?? null,
          imageCount: copied.length,
          createdAt: now,
          updatedAt: now,
        })
        await tx.insert(detailTemplateImages).values(
          copied.map((image) => ({
            id: newId('dtimg'),
            templateId,
            orgId: auth.orgId,
            projectId: auth.projectId,
            sortIndex: image.sortIndex,
            fileName: image.fileName,
            objectKey: image.objectKey,
          })),
        )
      })
    } catch (err) {
      await this.deleteKeys(copied.map((image) => image.objectKey))
      throw err
    }
    return this.get(auth, templateId)
  }

  async startPacket(
    auth: AuthContext,
    templateId: string,
    name: string,
  ): Promise<ReplicatePacketView> {
    const template = await this.requireTemplate(auth, templateId)
    const title = normalizeDetailTemplateName(name) ?? template.name
    const images = await this.templateImages(template.id)
    if (!images.length) throw AppError.validation('这个模板里没有详情图')
    const packetId = newId('pkt')
    const prefix = replicaPacketPrefix(auth.orgId, auth.projectId, packetId)
    const copied = await this.copyAll(
      prefix,
      images.map((image) => ({
        fileName: image.fileName,
        objectKey: image.objectKey,
        sortIndex: image.sortIndex,
      })),
    )
    const now = new Date()
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(replicaPackets).values({
          id: packetId,
          orgId: auth.orgId,
          projectId: auth.projectId,
          userId: auth.userId,
          name: title,
          state: 'learned',
          origin: 'template',
          detailTemplateId: template.id,
          createdAt: now,
          updatedAt: now,
        })
        await tx.insert(replicaPacketFiles).values(
          copied.map((image) => ({
            id: newId('rpf'),
            packetId,
            orgId: auth.orgId,
            projectId: auth.projectId,
            relativePath: packetDetailPath(image.fileName, image.sortIndex),
            kind: 'image',
            role: 'detail',
            objectKey: image.objectKey,
            regenerate: true,
            sortIndex: image.sortIndex,
          })),
        )
      })
    } catch (err) {
      await this.deleteKeys(copied.map((image) => image.objectKey))
      throw err
    }
    return this.packets.view(auth, packetId)
  }

  async replaceOnPacket(
    auth: AuthContext,
    packetId: string,
    templateId: string,
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, packetId)
    if (replicaOriginOf(packet.origin) !== 'template') {
      throw AppError.conflict('上传数据包的项目不能再改用详情图模板')
    }
    if (!REPLACE_STATES.has(packet.state)) {
      throw AppError.conflict('已经开始生成，更换模板请新建一个项目')
    }
    const template = await this.requireTemplate(auth, templateId)
    const images = await this.templateImages(template.id)
    if (!images.length) throw AppError.validation('这个模板里没有详情图')
    const previous = await listPacketFiles(this.db, packet.id)
    const previousKeys = previous.flatMap((file) =>
      file.objectKey &&
      file.objectKey.startsWith(
        replicaPacketPrefix(auth.orgId, auth.projectId, packet.id),
      )
        ? [file.objectKey]
        : [],
    )
    const prefix = replicaPacketPrefix(auth.orgId, auth.projectId, packet.id)
    const copied = await this.copyAll(
      prefix,
      images.map((image) => ({
        fileName: image.fileName,
        objectKey: image.objectKey,
        sortIndex: image.sortIndex,
      })),
    )
    const now = new Date()
    const nextState =
      packet.state === 'failed'
        ? packet.productId
          ? 'product_ready'
          : 'learned'
        : packet.state
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .delete(replicaPacketFiles)
          .where(eq(replicaPacketFiles.packetId, packet.id))
        await tx.insert(replicaPacketFiles).values(
          copied.map((image) => ({
            id: newId('rpf'),
            packetId: packet.id,
            orgId: auth.orgId,
            projectId: auth.projectId,
            relativePath: packetDetailPath(image.fileName, image.sortIndex),
            kind: 'image',
            role: 'detail',
            objectKey: image.objectKey,
            regenerate: true,
            sortIndex: image.sortIndex,
          })),
        )
        await tx
          .update(replicaPackets)
          .set({
            detailTemplateId: template.id,
            state: nextState,
            errorMessage: null,
            updatedAt: now,
          })
          .where(eq(replicaPackets.id, packet.id))
      })
    } catch (err) {
      await this.deleteKeys(copied.map((image) => image.objectKey))
      throw err
    }
    const fresh = new Set(copied.map((image) => image.objectKey))
    await this.deleteKeys(previousKeys.filter((key) => !fresh.has(key)))
    return this.packets.view(auth, packet.id)
  }

  private async templateImages(templateId: string) {
    return this.db
      .select()
      .from(detailTemplateImages)
      .where(eq(detailTemplateImages.templateId, templateId))
      .orderBy(asc(detailTemplateImages.sortIndex))
  }

  private async requireTemplate(auth: AuthContext, id: string) {
    const templateId = id.trim()
    if (!templateId) throw AppError.validation('缺少模板')
    const [row] = await this.db
      .select()
      .from(detailTemplates)
      .where(
        and(
          eq(detailTemplates.id, templateId),
          eq(detailTemplates.orgId, auth.orgId),
          eq(detailTemplates.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('详情图模板不存在')
    return row
  }

  private async resolveCategory(
    auth: AuthContext,
    category: { categoryId?: string | null; categoryName?: string } | undefined,
  ): Promise<string | null> {
    const named = normalizeDetailTemplateCategoryName(category?.categoryName ?? '')
    if (named) {
      const [existing] = await this.db
        .select()
        .from(detailTemplateCategories)
        .where(
          and(
            eq(detailTemplateCategories.orgId, auth.orgId),
            eq(detailTemplateCategories.projectId, auth.projectId),
            eq(detailTemplateCategories.name, named),
          ),
        )
        .limit(1)
      if (existing) return existing.id
      return (await this.createCategory(auth, named)).id
    }
    const categoryId = category?.categoryId?.trim() ?? ''
    if (!categoryId) return null
    return (await this.requireCategory(auth, categoryId)).id
  }

  private async requireCategory(auth: AuthContext, id: string) {
    const categoryId = id.trim()
    if (!categoryId) throw AppError.validation('缺少分类')
    const [row] = await this.db
      .select()
      .from(detailTemplateCategories)
      .where(
        and(
          eq(detailTemplateCategories.id, categoryId),
          eq(detailTemplateCategories.orgId, auth.orgId),
          eq(detailTemplateCategories.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('分类不存在')
    return row
  }

  private async categoryNames(auth: AuthContext): Promise<Map<string, string>> {
    const catalog = await this.categories(auth)
    return categoryNameMap(catalog.categories)
  }

  private summary(
    row: typeof detailTemplates.$inferSelect,
    signed: Map<string, string>,
    names: Map<string, string>,
  ): DetailTemplateSummary {
    return {
      id: row.id,
      name: row.name,
      imageCount: row.imageCount,
      categoryId: row.categoryId,
      categoryName: row.categoryId ? (names.get(row.categoryId) ?? null) : null,
      coverUrl: row.coverObjectKey ? (signed.get(row.coverObjectKey) ?? null) : null,
      sourcePacketId: row.sourcePacketId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async copyAll(
    prefix: string,
    sources: Array<{ fileName: string; objectKey: string; sortIndex: number }>,
  ): Promise<CopiedImage[]> {
    const copied: Array<CopiedImage | undefined> = new Array(sources.length)
    let cursor = 0
    const worker = async () => {
      while (cursor < sources.length) {
        const index = cursor
        cursor += 1
        const source = sources[index]
        if (!source) continue
        const object = await this.objects.getObject(source.objectKey)
        const ext = extensionOf(source.objectKey, object.contentType)
        const key = `${prefix}${newId('img')}${ext}`
        const contentType = object.contentType || contentTypeFor(ext)
        await this.objects.put({ key, body: object.body, contentType })
        copied[index] = {
          fileName: source.fileName,
          objectKey: key,
          sortIndex: source.sortIndex,
          contentType,
        }
      }
    }
    try {
      const workers = Math.min(COPY_CONCURRENCY, sources.length)
      await Promise.all(Array.from({ length: workers }, () => worker()))
    } catch (err) {
      await this.deleteKeys(
        copied.flatMap((image) => (image ? [image.objectKey] : [])),
      )
      throw err
    }
    return copied.filter((image): image is CopiedImage => Boolean(image))
  }

  private async signAll(keys: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(keys)]
    const out = new Map<string, string>()
    await Promise.all(
      unique.map(async (key) => {
        try {
          out.set(key, await this.objects.getSignedUrl(key, this.signedUrlTtlSec))
        } catch {
          /* a missing object stays unsigned */
        }
      }),
    )
    return out
  }

  private async deleteKeys(keys: string[]): Promise<void> {
    const remove = this.objects.delete?.bind(this.objects)
    if (!remove) return
    await Promise.all(
      [...new Set(keys)].map((key) => remove(key).catch(() => undefined)),
    )
  }
}

function categoryNameMap(categories: DetailTemplateCategory[]): Map<string, string> {
  return new Map(categories.map((category) => [category.id, category.name]))
}

function uniqueUploadFileNames(
  items: Array<{ fileName: string; objectKey: string; sortIndex: number }>,
): Array<{ fileName: string; objectKey: string; sortIndex: number }> {
  const seen = new Map<string, number>()
  return items.map((item, sortIndex) => {
    const count = seen.get(item.fileName) ?? 0
    seen.set(item.fileName, count + 1)
    if (count === 0) return { ...item, sortIndex }
    const dot = item.fileName.lastIndexOf('.')
    const fileName =
      dot > 0
        ? `${item.fileName.slice(0, dot)}-${count + 1}${item.fileName.slice(dot)}`
        : `${item.fileName}-${count + 1}`
    return { ...item, fileName, sortIndex }
  })
}

function packetDetailPath(fileName: string, sortIndex: number): string {
  return `详情图/${String(sortIndex).padStart(2, '0')}-${fileName}`
}

function clampPage(value: number | undefined, fallback: number): number {
  if (!value || !Number.isFinite(value)) return fallback
  return Math.min(DETAIL_TEMPLATE_PAGE_MAX, Math.max(1, Math.floor(value)))
}

function clampOffset(value: number | undefined): number {
  if (!value || !Number.isFinite(value) || value < 0) return 0
  return Math.floor(value)
}

function searchNeedle(raw: string | undefined): string | null {
  const needle = (raw ?? '').trim().replace(/[%_\\]/g, '').slice(0, 80)
  return needle || null
}

function extensionOf(key: string, contentType?: string): string {
  const fromKey = key.match(/(\.[a-z0-9]{2,5})$/i)?.[1]?.toLowerCase()
  if (
    fromKey &&
    ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'].includes(fromKey)
  ) {
    return fromKey === '.jpeg' ? '.jpg' : fromKey
  }
  const mime = (contentType ?? '').toLowerCase()
  if (mime.includes('png')) return '.png'
  if (mime.includes('webp')) return '.webp'
  if (mime.includes('gif')) return '.gif'
  if (mime.includes('bmp')) return '.bmp'
  if (mime.includes('avif')) return '.avif'
  return '.jpg'
}

function contentTypeFor(ext: string): string {
  if (ext === '.png') return 'image/png'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  if (ext === '.bmp') return 'image/bmp'
  if (ext === '.avif') return 'image/avif'
  return 'image/jpeg'
}
