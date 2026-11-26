import { and, desc, eq } from 'drizzle-orm'
import { replicaPacketFiles, replicaPackets } from '@vertexidea/db'
import {
  classifyPacketPath,
  defaultPacketImageRole,
  isReplicaPacketObjectKey,
  normalizePacketRelativePath,
  parseSellerText,
  parseShopUrl,
  replicaOriginOf,
  replicaPacketPrefix,
  type ReplicateCommitRequest,
  type ReplicatePacketTree,
  type ReplicatePacketView,
  type ReplicatePresignRequest,
  type ReplicatePresignUpload,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { AppError } from '../../http/errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { UploadService } from '../catalog/upload-service.js'
import {
  asStringRecord,
  ensureDetailRegenerateSelection,
  folderName,
  listPacketFiles,
  parentFolder,
  reconcilePacket,
  requirePacket,
} from './access.js'
import { createdPacketPhase, transitionPacket } from './packet-phase.js'

const MAX_FILES = 400
const MAX_TEXT_CHARS = 200_000

export class PacketService {
  constructor(
    private readonly db: Db,
    private readonly objects: ObjectStorePort,
    private readonly uploads: UploadService,
    private readonly signedUrlTtlSec: number,
  ) {}

  async create(auth: AuthContext, name: string): Promise<ReplicatePacketView> {
    const title = name.trim()
    if (!title) throw AppError.validation('请填写数据包名称')
    if (title.length > 256) throw AppError.validation('名称过长')
    const now = new Date()
    const id = newId('pkt')
    await this.db.insert(replicaPackets).values({
      id,
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      name: title,
      state: createdPacketPhase(),
      createdAt: now,
      updatedAt: now,
    })
    return this.view(auth, id)
  }

  async list(auth: AuthContext): Promise<ReplicatePacketView[]> {
    const rows = await this.db
      .select()
      .from(replicaPackets)
      .where(
        and(
          eq(replicaPackets.orgId, auth.orgId),
          eq(replicaPackets.projectId, auth.projectId),
        ),
      )
      .orderBy(desc(replicaPackets.updatedAt))
    const views: ReplicatePacketView[] = []
    for (const row of rows) {
      const files = await listPacketFiles(this.db, row.id)
      const packet = await reconcilePacket(this.db, row, files)
      views.push(await this.toView(packet, files))
    }
    return views
  }

  async view(auth: AuthContext, id: string): Promise<ReplicatePacketView> {
    const row = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, row.id)
    const packet = await reconcilePacket(this.db, row, files)
    return this.toView(packet, files)
  }

  async rename(
    auth: AuthContext,
    id: string,
    name: string,
  ): Promise<ReplicatePacketView> {
    const title = name.trim()
    if (!title) throw AppError.validation('请填写数据包名称')
    await requirePacket(this.db, auth, id)
    await this.db
      .update(replicaPackets)
      .set({ name: title.slice(0, 256), updatedAt: new Date() })
      .where(eq(replicaPackets.id, id))
    return this.view(auth, id)
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    const row = await requirePacket(this.db, auth, id)
    await this.db.delete(replicaPackets).where(eq(replicaPackets.id, row.id))
  }

  async presign(
    auth: AuthContext,
    id: string,
    body: ReplicatePresignRequest,
  ): Promise<{ uploads: ReplicatePresignUpload[] }> {
    const packet = await requirePacket(this.db, auth, id)
    refuseTemplateUpload(packet.origin)
    const files = Array.isArray(body?.files) ? body.files : []
    if (!files.length) throw AppError.validation('没有要上传的图片')
    if (files.length > MAX_FILES) {
      throw AppError.validation(`一次最多 ${MAX_FILES} 个文件`)
    }
    const uploads: ReplicatePresignUpload[] = []
    for (const file of files) {
      const relativePath = normalizePacketRelativePath(file?.relativePath ?? '')
      if (!relativePath) throw AppError.validation('文件路径无效')
      const kind = classifyPacketPath(relativePath)
      if (kind.kind !== 'image') continue
      const contentType = kind.contentType
      const contentLength = Number(file.contentLength)
      if (!Number.isFinite(contentLength) || contentLength < 1) {
        throw AppError.validation(`${relativePath} 缺少文件大小`)
      }
      const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
      const objectKey = `${replicaPacketPrefix(auth.orgId, auth.projectId, packet.id)}${newId('img')}.${ext}`
      const signed = await this.uploads.presign(auth, {
        kind: 'image',
        contentType,
        contentLength,
        objectKey,
      })
      uploads.push({
        relativePath,
        objectKey: signed.key,
        putUrl: signed.putUrl,
        headers: signed.headers,
        contentType,
      })
    }
    if (!uploads.length) throw AppError.validation('没有可上传的图片')
    return { uploads }
  }

  async commit(
    auth: AuthContext,
    id: string,
    body: ReplicateCommitRequest,
  ): Promise<ReplicatePacketView> {
    const packet = await requirePacket(this.db, auth, id)
    refuseTemplateUpload(packet.origin)
    const incoming = Array.isArray(body?.files) ? body.files : []
    const texts = Array.isArray(body?.texts) ? body.texts : []
    if (incoming.length + texts.length > MAX_FILES) {
      throw AppError.validation(`一次最多 ${MAX_FILES} 个文件`)
    }
    const seen = new Set<string>()
    const imageRows: Array<typeof replicaPacketFiles.$inferInsert> = []
    let order = 0
    for (const file of incoming) {
      const relativePath = normalizePacketRelativePath(file?.relativePath ?? '')
      const objectKey = typeof file?.objectKey === 'string' ? file.objectKey.trim() : ''
      if (!relativePath || !objectKey) throw AppError.validation('图片路径无效')
      if (seen.has(relativePath)) throw AppError.validation(`路径重复：${relativePath}`)
      const kind = classifyPacketPath(relativePath)
      if (kind.kind !== 'image') throw AppError.validation(`${relativePath} 不是图片`)
      if (
        !isReplicaPacketObjectKey(
          auth.orgId,
          auth.projectId,
          packet.id,
          objectKey,
        )
      ) {
        throw AppError.validation(`${relativePath} 的对象键不在这个数据包下`)
      }
      if (this.objects.exists) {
        const present = await this.objects.exists(objectKey)
        if (!present) throw AppError.validation(`${relativePath} 还没有传到对象存储`)
      }
      seen.add(relativePath)
      const role = defaultPacketImageRole(relativePath)
      imageRows.push({
        id: newId('pktf'),
        packetId: packet.id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        relativePath,
        kind: 'image',
        role,
        objectKey,
        // Detail folders are selected for regenerate by default (same as template start).
        regenerate: role === 'detail',
        approved: false,
        sortIndex: order,
        createdAt: new Date(),
      })
      order += 1
    }

    const textParts: string[] = []
    const urlParts: string[] = []
    const textRows: Array<typeof replicaPacketFiles.$inferInsert> = []
    for (const file of texts) {
      const relativePath = normalizePacketRelativePath(file?.relativePath ?? '')
      if (!relativePath) throw AppError.validation('文案路径无效')
      if (seen.has(relativePath)) continue
      const kind = classifyPacketPath(relativePath)
      if (kind.kind !== 'text' && kind.kind !== 'url') continue
      const bodyText = typeof file.body === 'string' ? file.body.slice(0, MAX_TEXT_CHARS) : ''
      seen.add(relativePath)
      if (kind.kind === 'text') textParts.push(bodyText)
      else urlParts.push(bodyText)
      textRows.push({
        id: newId('pktf'),
        packetId: packet.id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        relativePath,
        kind: kind.kind,
        role: 'other',
        textBody: bodyText,
        regenerate: false,
        approved: false,
        sortIndex: order,
        createdAt: new Date(),
      })
      order += 1
    }

    if (!imageRows.length && !textRows.length) {
      throw AppError.validation('数据包里没有图片或文案')
    }
    const sellerText = textParts.join('\n')
    const fields = parseSellerText(sellerText)
    const shopUrl = urlParts.map(parseShopUrl).find((url) => url) ?? null
    const now = new Date()
    await this.db
      .delete(replicaPacketFiles)
      .where(eq(replicaPacketFiles.packetId, packet.id))
    if (imageRows.length || textRows.length) {
      await this.db.insert(replicaPacketFiles).values([...imageRows, ...textRows])
    }
    await this.db
      .update(replicaPackets)
      .set({
        sellerText,
        shopUrl,
        fields,
        updatedAt: now,
      })
      .where(eq(replicaPackets.id, packet.id))
    await transitionPacket(this.db, packet, 'FILES_COMMITTED')
    return this.view(auth, packet.id)
  }

  async tree(auth: AuthContext, id: string): Promise<ReplicatePacketTree> {
    const packet = await requirePacket(this.db, auth, id)
    const files = (
      await ensureDetailRegenerateSelection(
        this.db,
        await listPacketFiles(this.db, packet.id),
      )
    ).filter((file) => file.kind === 'image' && file.objectKey)
    const signed = await this.signAll(
      files.flatMap((file) => (file.objectKey ? [file.objectKey] : [])),
    )
    const groups = new Map<string, typeof files>()
    for (const file of files) {
      const path = parentFolder(file.relativePath)
      const list = groups.get(path) ?? []
      list.push(file)
      groups.set(path, list)
    }
    const folders = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'zh'))
      .map(([path, list]) => ({
        path,
        name: folderName(path),
        role: list.every((item) => item.role === 'detail')
          ? ('detail' as const)
          : ('other' as const),
        images: list.map((item) => ({
          id: item.id,
          fileName: item.relativePath.split('/').pop() || item.relativePath,
          relativePath: item.relativePath,
          previewUrl: item.objectKey ? (signed.get(item.objectKey) ?? null) : null,
          regenerate: item.regenerate,
          orderIndex: item.sortIndex,
        })),
      }))
    return { folders }
  }

  async toView(
    packet: Awaited<ReturnType<typeof requirePacket>>,
    files: Awaited<ReturnType<typeof listPacketFiles>>,
  ): Promise<ReplicatePacketView> {
    const counts = { main: 0, detail: 0, raw: 0, other: 0, text: 0 }
    for (const file of files) {
      if (file.kind === 'text' || file.kind === 'url') {
        counts.text += 1
        continue
      }
      if (file.role === 'main' || file.role === 'detail' || file.role === 'raw') {
        counts[file.role] += 1
      } else {
        counts.other += 1
      }
    }
    const photoKeys = Array.isArray(packet.productPhotoKeys)
      ? packet.productPhotoKeys.filter((key) => typeof key === 'string' && key)
      : []
    const coverKey =
      files.find((file) => file.kind === 'image' && file.objectKey)?.objectKey ??
      photoKeys[0] ??
      null
    const signed = await this.signAll(
      [...photoKeys, ...(coverKey ? [coverKey] : [])].filter(
        (key, index, all) => all.indexOf(key) === index,
      ),
    )
    const copies = Array.isArray(packet.copies)
      ? packet.copies.flatMap((line) => {
          if (!line || typeof line !== 'object') return []
          const head = 'head' in line && typeof line.head === 'string' ? line.head : ''
          const body = 'body' in line && typeof line.body === 'string' ? line.body : ''
          return [{ head, body }]
        })
      : []
    const imageText = Array.isArray(packet.imageText)
      ? packet.imageText.flatMap((item) => {
          if (!item || typeof item !== 'object') return []
          const box = item as Record<string, unknown>
          if (typeof box.fileId !== 'string' || typeof box.text !== 'string') return []
          return [
            {
              id: typeof box.id === 'string' ? box.id : newId('box'),
              fileId: box.fileId,
              x: numberOr(box.x, 0),
              y: numberOr(box.y, 0),
              w: numberOr(box.w, 0.2),
              h: numberOr(box.h, 0.1),
              text: box.text,
              ...(typeof box.imageKey === 'string' ? { imageKey: box.imageKey } : {}),
              ...(typeof box.imageUrl === 'string' ? { imageUrl: box.imageUrl } : {}),
            },
          ]
        })
      : []
    const template =
      packet.template && typeof packet.template === 'object'
        ? {
            outfit: packet.template.outfit ?? null,
            scene: packet.template.scene ?? null,
            style: packet.template.style ?? null,
          }
        : null
    return {
      id: packet.id,
      name: packet.name,
      note: '',
      origin: replicaOriginOf(packet.origin),
      detailTemplateId: packet.detailTemplateId,
      state: packet.state,
      counts,
      profile: asStringRecord(packet.fields),
      spec: asStringRecord(packet.spec),
      imageObjectKeys: photoKeys,
      images: photoKeys.map((key) => ({
        objectKey: key,
        url: signed.get(key) ?? '',
        label: key.split('/').pop() || '实拍',
      })),
      paramImage: packet.paramImage,
      copies,
      imageText,
      imageBakeUndo:
        Array.isArray(packet.imageTextUndo) && packet.imageTextUndo.length > 0,
      detailUndo: Array.isArray(packet.detailUndo) && packet.detailUndo.length > 0,
      errorMessage: packet.errorMessage,
      productId: packet.productId,
      template,
      coverUrl: coverKey ? (signed.get(coverKey) ?? null) : null,
      updatedAt: packet.updatedAt.toISOString(),
    }
  }

  private async signAll(keys: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    await Promise.all(
      keys.map(async (key) => {
        try {
          out.set(key, await this.objects.getSignedUrl(key, this.signedUrlTtlSec))
        } catch {
          /* a missing object stays unsigned */
        }
      }),
    )
    return out
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function refuseTemplateUpload(origin: string): void {
  if (replicaOriginOf(origin) === 'template') {
    throw AppError.conflict('这个项目选用了详情图模板，不能再上传数据包')
  }
}
