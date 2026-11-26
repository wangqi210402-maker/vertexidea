import { and, eq, inArray } from 'drizzle-orm'
import sharp from 'sharp'
import {
  jobOutputs,
  jobs,
  productAssets,
  replicaPacketFiles,
  type ReplicaPacketFileRow,
} from '@vertexidea/db'
import {
  replicaPacketPrefix,
  type ReplicateExportView,
  type ReplicateGallery,
  type ReplicateGalleryItem,
  type ReplicateGenerateRequest,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { AppError } from '../../http/errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { JobService } from '../jobs/job-service.js'
import {
  asStringRecord,
  ensureDetailRegenerateSelection,
  listPacketFiles,
  parentFolder,
  reconcilePacket,
  requirePacket,
} from './access.js'
import {
  applyPacketEvent,
  packetExportRefusal,
  savePacketPhase,
  transitionPacket,
} from './packet-phase.js'
import type { PacketService } from './packet-service.js'
import { storeZip } from './zip.js'

const RESOLUTIONS = new Set(['1K', '2K', '4K'])

export class GenerateService {
  constructor(
    private readonly db: Db,
    private readonly objects: ObjectStorePort,
    private readonly jobs: JobService,
    private readonly packets: PacketService,
    private readonly signedUrlTtlSec: number,
  ) {}

  async generate(
    auth: AuthContext,
    id: string,
    body: ReplicateGenerateRequest,
  ): Promise<ReplicateGallery> {
    const packet = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, packet.id)
    const mode = body.mode === 'annotate' || body.mode === 'recognize' ? body.mode : 'swap'
    const targets = pickTargets(files, body)
    if (!targets.length) throw AppError.validation('没有要生成的图片')
    const productObjectKeys = await this.productKeys(auth, packet.productId, packet.productPhotoKeys)
    if (mode !== 'recognize' && !productObjectKeys.length) {
      throw AppError.validation('请先绑定带实拍图的商品')
    }
    const resolution = RESOLUTIONS.has(body.resolution ?? '') ? body.resolution! : '2K'
    const note = [body.note?.trim(), templateNote(packet.template), specNote(packet.spec)]
      .filter(Boolean)
      .join('\n')
    const feature = mode === 'recognize' ? 'recognize' : 'generate'
    await transitionPacket(this.db, packet, 'GENERATION_STARTED')
    const ready = targets.filter((file) => file.objectKey)
    const batch = await this.jobs.createBatch(auth, {
      module: 'replicate',
      feature,
      items: ready.map((file) => ({
        input: {
          mode,
          sourceObjectKey: file.objectKey,
          productObjectKeys,
          resolution,
          note,
          packetId: packet.id,
          fileId: file.id,
          count: 1,
        },
      })),
    })
    const units = batch.units ?? []
    if (units.length !== ready.length) {
      throw AppError.internal('复刻批次和图片数量不一致')
    }
    for (let index = 0; index < ready.length; index += 1) {
      const file = ready[index]!
      const unit = units[index]!
      await this.db
        .update(replicaPacketFiles)
        .set({ jobId: unit.id, previousJobId: file.jobId, approved: false })
        .where(eq(replicaPacketFiles.id, file.id))
    }
    return this.gallery(auth, packet.id)
  }

  async approve(auth: AuthContext, id: string, fileId: string): Promise<ReplicateGallery> {
    const packet = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, packet.id)
    const file = files.find((item) => item.id === fileId)
    if (!file) throw AppError.notFound('找不到这张图')
    await this.db
      .update(replicaPacketFiles)
      .set({ approved: true })
      .where(eq(replicaPacketFiles.id, file.id))
    return this.gallery(auth, packet.id)
  }

  async gallery(auth: AuthContext, id: string): Promise<ReplicateGallery> {
    const packet = await this.packets.view(auth, id)
    const row = await requirePacket(this.db, auth, id)
    const files = (
      await ensureDetailRegenerateSelection(
        this.db,
        await listPacketFiles(this.db, row.id),
      )
    ).filter((file) => file.kind === 'image')
    const jobIds = files.flatMap((file) => (file.jobId ? [file.jobId] : []))
    const jobRows = jobIds.length
      ? await this.db
          .select()
          .from(jobs)
          .where(and(eq(jobs.orgId, auth.orgId), inArray(jobs.id, jobIds)))
      : []
    const outputs = jobIds.length
      ? await this.db
          .select()
          .from(jobOutputs)
          .where(inArray(jobOutputs.jobId, jobIds))
      : []
    const keys = [
      ...files.flatMap((file) => (file.objectKey ? [file.objectKey] : [])),
      ...outputs.flatMap((output) => (output.objectKey ? [output.objectKey] : [])),
    ]
    const signed = await this.signAll(keys)
    const items: ReplicateGalleryItem[] = files.map((file) => {
      const job = jobRows.find((item) => item.id === file.jobId)
      const output = outputs.find((item) => item.jobId === file.jobId && item.objectKey)
      const previewUrl = file.objectKey ? (signed.get(file.objectKey) ?? null) : null
      const resultUrl = output?.objectKey ? (signed.get(output.objectKey) ?? null) : null
      const status = file.approved && resultUrl ? 'approved' : (job?.status ?? 'pending')
      return {
        fileId: file.id,
        slotId: resultUrl ? file.id : null,
        role: file.role,
        regenerate: file.regenerate,
        relativePath: file.relativePath,
        fileName: file.relativePath.split('/').pop() || file.relativePath,
        orderIndex: file.sortIndex,
        status,
        progress: job?.progress ?? null,
        objectKey: output?.objectKey ?? file.objectKey,
        previewUrl: resultUrl ?? previewUrl,
        resultUrl,
        errorMessage: job?.errorMessage ?? null,
        versions: output?.objectKey
          ? [
              {
                id: output.id,
                status: file.approved ? 'approved' : 'succeeded',
                objectKey: output.objectKey,
                previewUrl: resultUrl,
                current: true,
              },
            ]
          : [],
      }
    })
    return { packet, items }
  }

  async exportZip(
    auth: AuthContext,
    id: string,
    fileIds: string[],
  ): Promise<ReplicateExportView> {
    const packet = await requirePacket(this.db, auth, id)
    const files = await listPacketFiles(this.db, packet.id)
    const settled = await reconcilePacket(this.db, packet, files)
    const refusal = packetExportRefusal(settled.state)
    if (refusal) throw AppError.validation(refusal)
    const picked = new Set(fileIds.filter((item) => typeof item === 'string'))
    const chosen = files.filter((file) => file.kind === 'image' && picked.has(file.id))
    if (!chosen.length) throw AppError.validation('请选择要导出的图片')
    const jobIds = chosen.flatMap((file) => (file.jobId ? [file.jobId] : []))
    const outputs = jobIds.length
      ? await this.db.select().from(jobOutputs).where(inArray(jobOutputs.jobId, jobIds))
      : []
    const members: Array<{ name: string; body: Buffer; source: string }> = []
    const detailBuffers: Buffer[] = []
    for (const file of chosen) {
      const output = outputs.find((item) => item.jobId === file.jobId && item.objectKey)
      const key = output?.objectKey ?? file.objectKey
      if (!key) continue
      try {
        const object = await this.objects.getObject(key)
        members.push({
          name: file.relativePath,
          body: object.body,
          source: output?.objectKey ? 'generated' : 'original',
        })
        if (file.role === 'detail' && output?.objectKey) detailBuffers.push(object.body)
      } catch {
        /* skip a missing object and keep the rest of the pack */
      }
    }
    for (const file of files) {
      if (file.kind !== 'text' && file.kind !== 'url') continue
      if (!file.textBody) continue
      members.push({
        name: file.relativePath,
        body: Buffer.from(file.textBody, 'utf8'),
        source: 'text',
      })
    }
    if (!members.length) throw AppError.validation('没有可打包的文件')
    const exportId = newId('exp')
    const prefix = replicaPacketPrefix(auth.orgId, auth.projectId, packet.id)
    let longKey: string | null = null
    const long = await stitchLong(detailBuffers)
    if (long) {
      longKey = `${prefix}export/${exportId}-long.jpg`
      await this.objects.put({ key: longKey, body: long, contentType: 'image/jpeg' })
      members.push({ name: '详情图/详情长图.jpg', body: long, source: 'generated' })
    }
    const zipKey = `${prefix}export/${exportId}.zip`
    const zip = storeZip(members.map((item) => ({ name: item.name, body: item.body })))
    await this.objects.put({ key: zipKey, body: zip, contentType: 'application/zip' })
    const diff = {
      fileIds: chosen.map((file) => file.id),
      files: members.map((item) => ({ relativePath: item.name, source: item.source })),
    }
    await savePacketPhase(this.db, packet.id, applyPacketEvent(settled.state, 'EXPORT_FINISHED'), null, {
      export: {
        id: exportId,
        status: 'ready',
        objectKey: zipKey,
        longObjectKey: longKey,
        fileIds: chosen.map((file) => file.id),
        diff,
        errorMessage: null,
      },
    })
    return this.readExport(auth, packet.id)
  }

  async readExport(auth: AuthContext, id: string): Promise<ReplicateExportView> {
    const packet = await requirePacket(this.db, auth, id)
    const saved = packet.export
    if (!saved || typeof saved !== 'object') throw AppError.notFound('还没有导出')
    const objectKey = typeof saved.objectKey === 'string' ? saved.objectKey : null
    const longKey = typeof saved.longObjectKey === 'string' ? saved.longObjectKey : null
    const fileIds = Array.isArray(saved.fileIds)
      ? saved.fileIds.filter((item): item is string => typeof item === 'string')
      : []
    const diff =
      saved.diff && typeof saved.diff === 'object'
        ? (saved.diff as Record<string, unknown>)
        : {}
    return {
      id: typeof saved.id === 'string' ? saved.id : packet.id,
      status: typeof saved.status === 'string' ? saved.status : 'ready',
      downloadUrl: objectKey ? await this.signOne(objectKey) : null,
      diff,
      progress: 100,
      errorMessage: typeof saved.errorMessage === 'string' ? saved.errorMessage : null,
      fileIds,
      objectKey,
      longImageUrl: longKey ? await this.signOne(longKey) : null,
    }
  }

  private async productKeys(
    auth: AuthContext,
    productId: string | null,
    stored: string[] | null,
  ): Promise<string[]> {
    const direct = (stored ?? []).filter((key) => typeof key === 'string' && key)
    if (direct.length) return direct
    if (!productId) return []
    const assets = await this.db
      .select({ objectKey: productAssets.objectKey })
      .from(productAssets)
      .where(
        and(
          eq(productAssets.productId, productId),
          eq(productAssets.orgId, auth.orgId),
          eq(productAssets.projectId, auth.projectId),
        ),
      )
    return assets.map((asset) => asset.objectKey)
  }

  private async signAll(keys: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    await Promise.all(
      [...new Set(keys)].map(async (key) => {
        const url = await this.signOne(key)
        if (url) out.set(key, url)
      }),
    )
    return out
  }

  private async signOne(key: string): Promise<string | null> {
    try {
      return await this.objects.getSignedUrl(key, this.signedUrlTtlSec)
    } catch {
      return null
    }
  }
}

function pickTargets(
  files: ReplicaPacketFileRow[],
  body: ReplicateGenerateRequest,
): ReplicaPacketFileRow[] {
  const images = files.filter((file) => file.kind === 'image' && file.objectKey)
  const ids = new Set((body.fileIds ?? []).filter((item) => typeof item === 'string'))
  if (ids.size) return images.filter((file) => ids.has(file.id))
  if (body.folderPath) {
    return images.filter((file) => parentFolder(file.relativePath) === body.folderPath)
  }
  const marked = images.filter((file) => file.regenerate)
  if (marked.length) return marked
  const detail = images.filter((file) => file.role === 'detail')
  return detail.length ? detail : images
}

function templateNote(
  template: { outfit: string | null; scene: string | null; style: string | null } | null,
): string {
  if (!template) return ''
  return [template.style, template.outfit, template.scene].filter(Boolean).join('；')
}

function specNote(spec: unknown): string {
  const fields = asStringRecord(spec)
  return Object.entries(fields)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `${key}：${value}`)
    .join('\n')
}

async function stitchLong(buffers: Buffer[]): Promise<Buffer | null> {
  if (buffers.length < 2) return null
  try {
    const width = 750
    const slices: Array<{ body: Buffer; height: number }> = []
    let height = 0
    for (const buffer of buffers) {
      const body = await sharp(buffer)
        .rotate()
        .resize({ width, withoutEnlargement: false })
        .jpeg({ quality: 82 })
        .toBuffer()
      const meta = await sharp(body).metadata()
      const sliceHeight = meta.height ?? 0
      if (!sliceHeight) continue
      if (height + sliceHeight > 40000) break
      slices.push({ body, height: sliceHeight })
      height += sliceHeight
    }
    if (slices.length < 2 || height < 1) return null
    let top = 0
    return await sharp({
      create: { width, height, channels: 3, background: '#ffffff' },
    })
      .composite(slices.map((slice) => {
        const item = { input: slice.body, top, left: 0 }
        top += slice.height
        return item
      }))
      .jpeg({ quality: 82 })
      .toBuffer()
  } catch {
    return null
  }
}
