import { and, eq } from 'drizzle-orm'
import { products, replicaPacketFiles, replicaPackets } from '@vertexidea/db'
import {
  type CreateProductRequest,
  isReplicaPacketObjectKey,
  normalizePacketRelativePath,
  type ReplicateCopyLine,
  type ReplicateImageTextBox,
  type ReplicatePacketTree,
  type ReplicatePacketView,
  type ReplicateTemplateChoice,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { isUniqueViolation } from '../../infra/pg-errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { ProductService } from '../catalog/product-service.js'
import { assertTenantObjectKey } from '../catalog/upload-service.js'
import { listPacketFiles, parentFolder, requirePacket } from './access.js'
import { transitionPacket } from './packet-phase.js'
import type { PacketService } from './packet-service.js'

type DetailSnapshot = {
  op: 'add' | 'remove'
  file: {
    id: string
    relativePath: string
    role: string
    objectKey: string | null
    sortIndex: number
    regenerate: boolean
  }
}

export class ProjectService {
  constructor(
    private readonly db: Db,
    private readonly packets: PacketService,
    private readonly products: ProductService,
  ) {}

  async setRole(
    auth: AuthContext,
    id: string,
    path: string,
    role: 'detail' | 'other',
  ): Promise<ReplicatePacketTree> {
    const packet = await requirePacket(this.db, auth, id)
    if (role !== 'detail' && role !== 'other') {
      throw AppError.validation('文件夹角色无效')
    }
    const files = await listPacketFiles(this.db, packet.id)
    const ids = files
      .filter((file) => file.kind === 'image' && parentFolder(file.relativePath) === path)
      .map((file) => file.id)
    if (ids.length) {
      for (const fileId of ids) {
        await this.db
          .update(replicaPacketFiles)
          .set(role === 'detail' ? { role, regenerate: true } : { role })
          .where(eq(replicaPacketFiles.id, fileId))
      }
    }
    return this.packets.tree(auth, packet.id)
  }

  async setSelection(
    auth: AuthContext,
    id: string,
    body: { regenerate: boolean; path?: string; assetIds?: string[] },
  ): Promise<ReplicatePacketTree> {
    const packet = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, packet.id)
    const wanted = new Set(
      Array.isArray(body.assetIds) ? body.assetIds.filter((item) => typeof item === 'string') : [],
    )
    const targets = files.filter((file) => {
      if (file.kind !== 'image') return false
      if (wanted.size) return wanted.has(file.id)
      if (typeof body.path === 'string' && body.path) {
        return parentFolder(file.relativePath) === body.path
      }
      return true
    })
    for (const file of targets) {
      await this.db
        .update(replicaPacketFiles)
        .set({ regenerate: body.regenerate === true })
        .where(eq(replicaPacketFiles.id, file.id))
    }
    return this.packets.tree(auth, packet.id)
  }

  async bindProduct(
    auth: AuthContext,
    id: string,
    body: {
      productId?: string | null
      spec?: Record<string, string>
      imageObjectKeys?: string[]
      paramImage?: boolean
    },
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const productId = body.productId?.trim() || null
    if (productId) await this.products.get(auth, productId)
    const photoKeys = (body.imageObjectKeys ?? [])
      .filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
      .map((key) => key.trim())
    for (const key of photoKeys) assertTenantObjectKey(auth, key)
    const spec: Record<string, string> = {}
    for (const [key, value] of Object.entries(body.spec ?? {})) {
      if (typeof value === 'string') spec[key] = value
    }
    await this.db
      .update(replicaPackets)
      .set({
        productId,
        productPhotoKeys: photoKeys,
        spec,
        paramImage: body.paramImage === true,
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    await transitionPacket(this.db, packet, 'PRODUCT_SAVED')
    return this.packets.view(auth, packet.id)
  }

  async saveTemplate(
    auth: AuthContext,
    id: string,
    template: ReplicateTemplateChoice,
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    await this.db
      .update(replicaPackets)
      .set({
        template: {
          outfit: template.outfit ?? null,
          scene: template.scene ?? null,
          style: template.style ?? null,
        },
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async saveCopies(
    auth: AuthContext,
    id: string,
    lines: ReplicateCopyLine[],
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const copies = (lines ?? []).flatMap((line) => {
      if (!line || typeof line.head !== 'string' || typeof line.body !== 'string') return []
      return [{ head: line.head.slice(0, 200), body: line.body.slice(0, 2000) }]
    })
    await this.db
      .update(replicaPackets)
      .set({ copies, updatedAt: new Date() })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async saveImageText(
    auth: AuthContext,
    id: string,
    boxes: ReplicateImageTextBox[],
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const previous = Array.isArray(packet.imageText) ? packet.imageText : []
    const undo = Array.isArray(packet.imageTextUndo) ? packet.imageTextUndo : []
    await this.db
      .update(replicaPackets)
      .set({
        imageText: boxes,
        imageTextUndo: [...undo, previous].slice(-20),
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async undoImageText(auth: AuthContext, id: string): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const undo = Array.isArray(packet.imageTextUndo) ? [...packet.imageTextUndo] : []
    const previous = undo.pop()
    await this.db
      .update(replicaPackets)
      .set({
        imageText: Array.isArray(previous) ? previous : [],
        imageTextUndo: undo,
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async addDetail(
    auth: AuthContext,
    id: string,
    body: {
      relativePath: string
      objectKey: string
      afterFileId?: string
      beforeFileId?: string
      folderPath?: string
    },
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const folder = body.folderPath?.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') ?? ''
    const name = normalizePacketRelativePath(body.relativePath) ?? ''
    const relativePath = folder && !name.includes('/') ? `${folder}/${name.split('/').pop()}` : name
    const safePath = normalizePacketRelativePath(relativePath)
    const objectKey = body.objectKey?.trim() ?? ''
    if (!safePath || !objectKey) throw AppError.validation('详情图路径无效')
    if (!isReplicaPacketObjectKey(auth.orgId, auth.projectId, packet.id, objectKey)) {
      throw AppError.validation('详情图对象键不在这个数据包下')
    }
    const files = await listPacketFiles(this.db, packet.id)
    let sortIndex = files.length
    const after = files.find((file) => file.id === body.afterFileId)
    const before = files.find((file) => file.id === body.beforeFileId)
    if (after) sortIndex = after.sortIndex + 1
    else if (before) sortIndex = before.sortIndex
    const fileId = newId('pktf')
    const snapshot: DetailSnapshot = {
      op: 'add',
      file: {
        id: fileId,
        relativePath: safePath,
        role: 'detail',
        objectKey,
        sortIndex,
        regenerate: true,
      },
    }
    try {
      await this.db.insert(replicaPacketFiles).values({
        id: fileId,
        packetId: packet.id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        relativePath: safePath,
        kind: 'image',
        role: 'detail',
        objectKey,
        regenerate: true,
        approved: false,
        sortIndex,
        createdAt: new Date(),
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.validation('这张详情图已经在数据包里')
      throw err
    }
    const undo = Array.isArray(packet.detailUndo) ? packet.detailUndo : []
    await this.db
      .update(replicaPackets)
      .set({
        detailUndo: [...undo, snapshot].slice(-20),
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async deleteDetail(
    auth: AuthContext,
    id: string,
    fileId: string,
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, packet.id)
    const file = files.find((item) => item.id === fileId && item.kind === 'image')
    if (!file) throw AppError.notFound('找不到这张详情图')
    const snapshot: DetailSnapshot = {
      op: 'remove',
      file: {
        id: file.id,
        relativePath: file.relativePath,
        role: file.role,
        objectKey: file.objectKey,
        sortIndex: file.sortIndex,
        regenerate: file.regenerate,
      },
    }
    await this.db.delete(replicaPacketFiles).where(eq(replicaPacketFiles.id, file.id))
    const undo = Array.isArray(packet.detailUndo) ? packet.detailUndo : []
    await this.db
      .update(replicaPackets)
      .set({
        detailUndo: [...undo, snapshot].slice(-20),
        updatedAt: new Date(),
      })
      .where(eq(replicaPackets.id, packet.id))
    return this.packets.view(auth, packet.id)
  }

  async undoDetail(
    auth: AuthContext,
    id: string,
  ): Promise<{ ok: true; op: 'add' | 'remove'; fileId: string }> {
    const packet = await requirePacket(this.db, auth, id)
    const undo = Array.isArray(packet.detailUndo)
      ? [...(packet.detailUndo as DetailSnapshot[])]
      : []
    const last = undo.pop()
    if (!last?.file?.id || (last.op !== 'add' && last.op !== 'remove')) {
      throw AppError.validation('没有可撤销的详情图')
    }
    if (last.op === 'add') {
      await this.db
        .delete(replicaPacketFiles)
        .where(eq(replicaPacketFiles.id, last.file.id))
    } else {
      await this.db.insert(replicaPacketFiles).values({
        id: last.file.id,
        packetId: packet.id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        relativePath: last.file.relativePath,
        kind: 'image',
        role: last.file.role === 'detail' ? 'detail' : 'other',
        objectKey: last.file.objectKey,
        regenerate: last.file.regenerate,
        approved: false,
        sortIndex: last.file.sortIndex,
        createdAt: new Date(),
      })
    }
    await this.db
      .update(replicaPackets)
      .set({ detailUndo: undo, updatedAt: new Date() })
      .where(eq(replicaPackets.id, packet.id))
    return { ok: true, op: last.op, fileId: last.file.id }
  }

  async listProducts(
    auth: AuthContext,
    query: {
      q?: string
      category?: string
      page?: number
      pageSize?: number
    } = {},
  ) {
    const page = await this.products.list(auth, {
      q: query.q,
      category: query.category,
      page: query.page,
      pageSize: query.pageSize ?? 100,
    })
    return {
      items: page.items.map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        category: item.category,
        coverUrl: item.coverUrl ?? null,
        assetCount: item.assetCount,
      })),
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
    }
  }

  async productPhotos(auth: AuthContext, productId: string) {
    const detail = await this.products.getDetail(auth, productId)
    return {
      items: detail.assets.map((asset) => ({
        objectKey: asset.objectKey,
        url: asset.url,
        label: asset.label,
      })),
    }
  }

  async listBrands(auth: AuthContext) {
    const rows = await this.db
      .select({ category: products.category })
      .from(products)
      .where(
        and(eq(products.orgId, auth.orgId), eq(products.projectId, auth.projectId)),
      )
    const names = [...new Set(rows.map((row) => row.category.trim()).filter(Boolean))]
    return { items: names.map((name) => ({ id: name, name })) }
  }

  createBrand(name: string) {
    const title = name.trim()
    if (!title) throw AppError.validation('请填写品牌')
    return { id: title, name: title }
  }

  createProduct(auth: AuthContext, body: CreateProductRequest) {
    return this.products.create(auth, body)
  }
}
