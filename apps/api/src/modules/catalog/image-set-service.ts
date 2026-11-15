import { and, asc, eq, sql } from 'drizzle-orm'
import { imageSetGroups, imageSetScenes, imageSets } from '@vertexidea/db'
import type {
  CreateImageSetGroupRequest,
  CreateImageSetRequest,
  ImageSetDetail,
  ImageSetGroup,
  ImageSetListResponse,
  ImageSetScene,
  ImageSetSummary,
  RegisterImageSetSceneRequest,
  RegisterImageSetScenesRequest,
  UpdateImageSetGroupRequest,
  UpdateImageSetRequest,
  UpdateImageSetSceneRequest,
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
import { assertTenantObjectKey } from './upload-service.js'

export class ImageSetService {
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
  ): Promise<T> {
    return this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      resource: HotResource.imageSets,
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
      resource: HotResource.imageSets,
    })
  }

  async listGroups(auth: AuthContext): Promise<ImageSetGroup[]> {
    return this.hotRead(auth, { op: 'groups' }, () => this.listGroupsCold(auth))
  }

  private async listGroupsCold(auth: AuthContext): Promise<ImageSetGroup[]> {
    const rows = await this.db
      .select()
      .from(imageSetGroups)
      .where(
        and(
          eq(imageSetGroups.orgId, auth.orgId),
          eq(imageSetGroups.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(imageSetGroups.sortOrder), asc(imageSetGroups.name))
    return rows.map(groupToDto)
  }

  async createGroup(
    auth: AuthContext,
    body: CreateImageSetGroupRequest,
  ): Promise<ImageSetGroup> {
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 128) throw AppError.validation('名称过长')

    const existing = await this.db
      .select()
      .from(imageSetGroups)
      .where(
        and(
          eq(imageSetGroups.orgId, auth.orgId),
          eq(imageSetGroups.projectId, auth.projectId),
          eq(imageSetGroups.name, name),
        ),
      )
      .limit(1)
    if (existing[0]) return groupToDto(existing[0])

    const countRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(imageSetGroups)
      .where(
        and(
          eq(imageSetGroups.orgId, auth.orgId),
          eq(imageSetGroups.projectId, auth.projectId),
        ),
      )
    const sortOrder = Number(countRows[0]?.count ?? 0)
    const now = new Date()
    const id = newId('isg')
    await this.db.insert(imageSetGroups).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      name,
      sortOrder,
      createdAt: now,
      updatedAt: now,
    })
    const [row] = await this.db
      .select()
      .from(imageSetGroups)
      .where(eq(imageSetGroups.id, id))
      .limit(1)
    await this.dropHot(auth)
    return groupToDto(row!)
  }

  async updateGroup(
    auth: AuthContext,
    id: string,
    body: UpdateImageSetGroupRequest,
  ): Promise<ImageSetGroup> {
    const row = await this.requireGroup(auth, id)
    const patch: Partial<typeof imageSetGroups.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 128) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.sortOrder !== undefined) {
      patch.sortOrder = Number(body.sortOrder)
    }
    await this.db
      .update(imageSetGroups)
      .set(patch)
      .where(eq(imageSetGroups.id, row.id))
    const [next] = await this.db
      .select()
      .from(imageSetGroups)
      .where(eq(imageSetGroups.id, id))
      .limit(1)
    await this.dropHot(auth)
    return groupToDto(next!)
  }

  async deleteGroup(auth: AuthContext, id: string): Promise<void> {
    await this.requireGroup(auth, id)
    const [used] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(imageSets)
      .where(
        and(
          eq(imageSets.orgId, auth.orgId),
          eq(imageSets.projectId, auth.projectId),
          eq(imageSets.groupId, id),
        ),
      )
    if (Number(used?.count ?? 0) > 0) {
      throw AppError.validation('无法删除非空套图分组')
    }
    await this.db.delete(imageSetGroups).where(eq(imageSetGroups.id, id))
    await this.dropHot(auth)
  }

  async list(
    auth: AuthContext,
    query: { groupId?: string; q?: string } = {},
  ): Promise<ImageSetListResponse> {
    return this.hotRead(
      auth,
      {
        op: 'list',
        groupId: query.groupId ?? '',
        q: query.q?.trim() ?? '',
      },
      () => this.listCold(auth, query),
    )
  }

  private async listCold(
    auth: AuthContext,
    query: { groupId?: string; q?: string } = {},
  ): Promise<ImageSetListResponse> {
    const groups = await this.listGroupsCold(auth)
    const groupById = new Map(groups.map((g) => [g.id, g]))

    let rows = await this.db
      .select()
      .from(imageSets)
      .where(
        and(
          eq(imageSets.orgId, auth.orgId),
          eq(imageSets.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(imageSets.updatedAt))

    // Newest first for the wall.
    rows = [...rows].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    )

    if (query.groupId && query.groupId !== 'all') {
      rows = rows.filter((r) => r.groupId === query.groupId)
    }
    const q = query.q?.trim().toLowerCase()
    if (q) {
      rows = rows.filter((r) => {
        const g = groupById.get(r.groupId)?.name ?? ''
        return (
          r.name.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          g.toLowerCase().includes(q)
        )
      })
    }

    const sets = await Promise.all(
      rows.map((row) => this.toSummary(row, groupById.get(row.groupId)?.name ?? '')),
    )
    return { groups, sets }
  }

  async get(auth: AuthContext, id: string): Promise<ImageSetDetail> {
    if (!isCacheableId(id)) throw AppError.validation('无效的 ID')
    const detail = await this.hotRead<ImageSetDetail | null>(
      auth,
      { op: 'get', id },
      () => this.loadDetail(auth, id),
      true,
    )
    if (!detail) throw AppError.notFound('套图不存在')
    return detail
  }

  private async loadDetail(
    auth: AuthContext,
    id: string,
  ): Promise<ImageSetDetail | null> {
    const [row] = await this.db
      .select()
      .from(imageSets)
      .where(
        and(
          eq(imageSets.id, id),
          eq(imageSets.orgId, auth.orgId),
          eq(imageSets.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) return null
    const group = await this.requireGroup(auth, row.groupId)
    const scenes = await this.loadScenes(auth, row.id)
    const summary = await this.toSummary(row, group.name)
    return { ...summary, scenes }
  }

  async create(
    auth: AuthContext,
    body: CreateImageSetRequest,
  ): Promise<ImageSetDetail> {
    const name = String(body?.name ?? '').trim()
    if (!name) throw AppError.validation('请填写名称')
    if (name.length > 256) throw AppError.validation('名称过长')
    const groupId = String(body?.groupId ?? '').trim()
    if (!groupId) throw AppError.validation('缺少分组 ID')
    await this.requireGroup(auth, groupId)

    const id = newId('iset')
    const now = new Date()
    await this.db.insert(imageSets).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      groupId,
      name,
      coverObjectKey: null,
      sceneCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    await this.dropHot(auth)
    return this.get(auth, id)
  }

  async update(
    auth: AuthContext,
    id: string,
    body: UpdateImageSetRequest,
  ): Promise<ImageSetDetail> {
    const row = await this.requireSet(auth, id)
    const patch: Partial<typeof imageSets.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 256) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.groupId !== undefined) {
      const groupId = String(body.groupId).trim()
      if (!groupId) throw AppError.validation('缺少分组 ID')
      await this.requireGroup(auth, groupId)
      patch.groupId = groupId
    }
    await this.db.update(imageSets).set(patch).where(eq(imageSets.id, row.id))
    await this.dropHot(auth)
    return this.get(auth, id)
  }

  async delete(auth: AuthContext, id: string): Promise<void> {
    await this.requireSet(auth, id)
    await this.db.delete(imageSets).where(eq(imageSets.id, id))
    await this.dropHot(auth)
  }

  async registerScenes(
    auth: AuthContext,
    setId: string,
    body: RegisterImageSetScenesRequest | RegisterImageSetSceneRequest,
  ): Promise<ImageSetDetail> {
    const row = await this.requireSet(auth, setId)
    const items: RegisterImageSetSceneRequest[] = Array.isArray(
      (body as RegisterImageSetScenesRequest)?.scenes,
    )
      ? (body as RegisterImageSetScenesRequest).scenes
      : [body as RegisterImageSetSceneRequest]

    if (items.length === 0) throw AppError.validation('请添加场景')

    const existing = await this.db
      .select()
      .from(imageSetScenes)
      .where(eq(imageSetScenes.setId, setId))
    let nextSort =
      existing.reduce((m, s) => Math.max(m, s.sortOrder), -1) + 1

    const prefix = `${auth.orgId}/${auth.projectId}/image-sets/${setId}/`

    for (const raw of items) {
      const objectKey = String(raw.objectKey ?? '').trim()
      if (!objectKey) throw AppError.validation('缺少对象键')
      assertTenantObjectKey(auth, objectKey)
      if (!objectKey.startsWith(prefix)) {
        throw AppError.forbidden('对象键超出套图范围')
      }
      const name = String(raw.name ?? '').trim() || '场景'
      if (name.length > 256) throw AppError.validation('名称过长')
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
      const sceneId = String(raw.id ?? '').trim() || newId('isc')
      const sortOrder =
        raw.sortOrder != null && Number.isFinite(Number(raw.sortOrder))
          ? Number(raw.sortOrder)
          : nextSort++

      await this.db.insert(imageSetScenes).values({
        id: sceneId,
        setId,
        orgId: auth.orgId,
        projectId: auth.projectId,
        objectKey,
        thumbObjectKey,
        name,
        sortOrder,
        createdAt: new Date(),
      })
    }

    await this.refreshCoverAndCount(setId)
    await this.dropHot(auth)
    return this.get(auth, row.id)
  }

  async updateScene(
    auth: AuthContext,
    setId: string,
    sceneId: string,
    body: UpdateImageSetSceneRequest,
  ): Promise<ImageSetDetail> {
    await this.requireSet(auth, setId)
    const [scene] = await this.db
      .select()
      .from(imageSetScenes)
      .where(
        and(
          eq(imageSetScenes.id, sceneId),
          eq(imageSetScenes.setId, setId),
          eq(imageSetScenes.orgId, auth.orgId),
          eq(imageSetScenes.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!scene) throw AppError.notFound('场景不存在')

    const patch: Partial<typeof imageSetScenes.$inferInsert> = {}
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw AppError.validation('请填写名称')
      if (name.length > 256) throw AppError.validation('名称过长')
      patch.name = name
    }
    if (body.sortOrder !== undefined) {
      patch.sortOrder = Number(body.sortOrder)
    }
    if (Object.keys(patch).length > 0) {
      await this.db
        .update(imageSetScenes)
        .set(patch)
        .where(eq(imageSetScenes.id, sceneId))
    }
    await this.refreshCoverAndCount(setId)
    await this.dropHot(auth)
    return this.get(auth, setId)
  }

  async deleteScene(
    auth: AuthContext,
    setId: string,
    sceneId: string,
  ): Promise<ImageSetDetail> {
    await this.requireSet(auth, setId)
    const [scene] = await this.db
      .select()
      .from(imageSetScenes)
      .where(
        and(
          eq(imageSetScenes.id, sceneId),
          eq(imageSetScenes.setId, setId),
          eq(imageSetScenes.orgId, auth.orgId),
          eq(imageSetScenes.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!scene) throw AppError.notFound('场景不存在')
    await this.db.delete(imageSetScenes).where(eq(imageSetScenes.id, sceneId))
    await this.refreshCoverAndCount(setId)
    await this.dropHot(auth)
    return this.get(auth, setId)
  }

  private async refreshCoverAndCount(setId: string): Promise<void> {
    const scenes = await this.db
      .select()
      .from(imageSetScenes)
      .where(eq(imageSetScenes.setId, setId))
      .orderBy(asc(imageSetScenes.sortOrder), asc(imageSetScenes.createdAt))
    const cover = scenes.find((s) => s.objectKey)?.objectKey ?? null
    await this.db
      .update(imageSets)
      .set({
        coverObjectKey: cover,
        sceneCount: scenes.length,
        updatedAt: new Date(),
      })
      .where(eq(imageSets.id, setId))
  }

  private async loadScenes(
    auth: AuthContext,
    setId: string,
  ): Promise<ImageSetScene[]> {
    const rows = await this.db
      .select()
      .from(imageSetScenes)
      .where(
        and(
          eq(imageSetScenes.setId, setId),
          eq(imageSetScenes.orgId, auth.orgId),
          eq(imageSetScenes.projectId, auth.projectId),
        ),
      )
      .orderBy(asc(imageSetScenes.sortOrder), asc(imageSetScenes.createdAt))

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
        return {
          id: sc.id,
          name: sc.name,
          sortOrder: sc.sortOrder,
          objectKey: sc.objectKey,
          thumbObjectKey: sc.thumbObjectKey?.trim() || null,
          thumbUrl,
          imageUrl,
        }
      }),
    )
  }

  private async toSummary(
    row: typeof imageSets.$inferSelect,
    groupName: string,
  ): Promise<ImageSetSummary> {
    let coverUrl: string | null = null
    const [firstScene] = await this.db
      .select({
        objectKey: imageSetScenes.objectKey,
        thumbObjectKey: imageSetScenes.thumbObjectKey,
      })
      .from(imageSetScenes)
      .where(eq(imageSetScenes.setId, row.id))
      .orderBy(asc(imageSetScenes.sortOrder), asc(imageSetScenes.createdAt))
      .limit(1)
    const thumbKey = firstScene?.thumbObjectKey?.trim() || null
    const mainKey = firstScene?.objectKey || row.coverObjectKey || null
    /** Key that matches the URL we actually put in coverUrl. */
    let coverObjectKey: string | null = null
    if (mainKey) {
      coverUrl = await this.objects.getSignedUrl(mainKey, this.signedTtlSec)
      coverObjectKey = mainKey
      if (thumbKey && thumbKey !== mainKey) {
        try {
          coverUrl = await this.objects.getSignedUrl(
            thumbKey,
            this.signedTtlSec,
          )
          coverObjectKey = thumbKey
        } catch {
          /* keep the main URL that already succeeded */
        }
      }
    } else if (thumbKey) {
      coverUrl = await this.objects.getSignedUrl(thumbKey, this.signedTtlSec)
      coverObjectKey = thumbKey
    }
    return {
      id: row.id,
      groupId: row.groupId,
      group: groupName,
      name: row.name,
      count: row.sceneCount,
      coverUrl,
      coverObjectKey,
    }
  }

  private async requireGroup(
    auth: AuthContext,
    id: string,
  ): Promise<typeof imageSetGroups.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(imageSetGroups)
      .where(
        and(
          eq(imageSetGroups.id, id),
          eq(imageSetGroups.orgId, auth.orgId),
          eq(imageSetGroups.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('套图分组不存在')
    return row
  }

  private async requireSet(
    auth: AuthContext,
    id: string,
  ): Promise<typeof imageSets.$inferSelect> {
    const [row] = await this.db
      .select()
      .from(imageSets)
      .where(
        and(
          eq(imageSets.id, id),
          eq(imageSets.orgId, auth.orgId),
          eq(imageSets.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) throw AppError.notFound('套图不存在')
    return row
  }
}

function groupToDto(row: typeof imageSetGroups.$inferSelect): ImageSetGroup {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
