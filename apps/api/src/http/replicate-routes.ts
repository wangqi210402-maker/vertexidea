import type { FastifyInstance } from 'fastify'
import {
  ApiPath,
  type CreateProductRequest,
  type ReplicateCommitRequest,
  type ReplicateCopyLine,
  type ReplicateGenerateRequest,
  type ReplicateImageTextBox,
  type ReplicatePresignRequest,
  type ReplicateTemplateChoice,
} from '@vertexidea/shared'
import type { AppContext } from '../app-context.js'
import { AppError } from './errors.js'
import { requireAuth } from './auth-hook.js'
import { sendSuccess } from './envelope.js'

export async function registerReplicateRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  const replicate = ctx.replicate

  app.get(ApiPath.replicatePackets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    return sendSuccess(reply, await replicate.packets.list(auth), req.requestId)
  })

  app.post(ApiPath.replicatePackets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as { name?: string }
    const view = await replicate.packets.create(auth, body?.name ?? '')
    return sendSuccess(reply, view, req.requestId, 201)
  })

  app.get(ApiPath.replicatePacket(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(reply, await replicate.packets.view(auth, id), req.requestId)
  })

  app.patch(ApiPath.replicatePacket(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { name?: string }
    return sendSuccess(
      reply,
      await replicate.packets.rename(auth, id, body?.name ?? ''),
      req.requestId,
    )
  })

  app.delete(ApiPath.replicatePacket(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    await replicate.packets.remove(auth, id)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(
    ApiPath.replicatePacketPresign(':id'),
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      const { id } = req.params as { id: string }
      const data = await replicate.packets.presign(
        auth,
        id,
        (req.body ?? {}) as ReplicatePresignRequest,
      )
      return sendSuccess(reply, data, req.requestId)
    },
  )

  app.post(
    ApiPath.replicatePacketCommit(':id'),
    { bodyLimit: 8 * 1024 * 1024 },
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      const { id } = req.params as { id: string }
      const view = await replicate.packets.commit(
        auth,
        id,
        (req.body ?? {}) as ReplicateCommitRequest,
      )
      return sendSuccess(reply, view, req.requestId)
    },
  )

  app.get(ApiPath.replicatePacketTree(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(reply, await replicate.packets.tree(auth, id), req.requestId)
  })

  app.post(ApiPath.replicatePacketRole(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { path?: string; role?: 'detail' | 'other' }
    if (!body?.path || (body.role !== 'detail' && body.role !== 'other')) {
      throw AppError.validation('请指定文件夹和角色')
    }
    return sendSuccess(
      reply,
      await replicate.projects.setRole(auth, id, body.path, body.role),
      req.requestId,
    )
  })

  app.post(ApiPath.replicatePacketSelection(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as {
      regenerate?: boolean
      path?: string
      assetIds?: string[]
    }
    return sendSuccess(
      reply,
      await replicate.projects.setSelection(auth, id, {
        regenerate: body?.regenerate === true,
        path: body?.path,
        assetIds: body?.assetIds,
      }),
      req.requestId,
    )
  })

  app.put(ApiPath.replicatePacketProduct(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as {
      productId?: string | null
      spec?: Record<string, string>
      imageObjectKeys?: string[]
      paramImage?: boolean
    }
    return sendSuccess(
      reply,
      await replicate.projects.bindProduct(auth, id, body ?? {}),
      req.requestId,
    )
  })

  app.put(ApiPath.replicatePacketTemplate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = (req.body ?? {}) as ReplicateTemplateChoice
    return sendSuccess(
      reply,
      await replicate.projects.saveTemplate(auth, id, body),
      req.requestId,
    )
  })

  app.put(ApiPath.replicatePacketCopies(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { lines?: ReplicateCopyLine[] }
    return sendSuccess(
      reply,
      await replicate.projects.saveCopies(auth, id, body?.lines ?? []),
      req.requestId,
    )
  })

  app.put(ApiPath.replicatePacketImageText(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { boxes?: ReplicateImageTextBox[] }
    return sendSuccess(
      reply,
      await replicate.projects.saveImageText(auth, id, body?.boxes ?? []),
      req.requestId,
    )
  })

  app.post(ApiPath.replicatePacketImageTextUndo(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(
      reply,
      await replicate.projects.undoImageText(auth, id),
      req.requestId,
    )
  })

  app.post(ApiPath.replicatePacketGenerate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(
      reply,
      await replicate.generate.generate(
        auth,
        id,
        (req.body ?? {}) as ReplicateGenerateRequest,
      ),
      req.requestId,
    )
  })

  app.get(ApiPath.replicatePacketGallery(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(reply, await replicate.generate.gallery(auth, id), req.requestId)
  })

  app.post(
    ApiPath.replicatePacket(':id') + '/slots/:fileId/approve',
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      const { id, fileId } = req.params as { id: string; fileId: string }
      return sendSuccess(
        reply,
        await replicate.generate.approve(auth, id, fileId),
        req.requestId,
      )
    },
  )

  app.post(ApiPath.replicatePacketExport(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { fileIds?: string[] }
    return sendSuccess(
      reply,
      await replicate.generate.exportZip(auth, id, body?.fileIds ?? []),
      req.requestId,
    )
  })

  app.get(ApiPath.replicatePacketExport(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(reply, await replicate.generate.readExport(auth, id), req.requestId)
  })

  app.post(ApiPath.replicatePacketDetail(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as {
      relativePath?: string
      objectKey?: string
      afterFileId?: string
      beforeFileId?: string
      folderPath?: string
    }
    return sendSuccess(
      reply,
      await replicate.projects.addDetail(auth, id, {
        relativePath: body?.relativePath ?? '',
        objectKey: body?.objectKey ?? '',
        afterFileId: body?.afterFileId,
        beforeFileId: body?.beforeFileId,
        folderPath: body?.folderPath,
      }),
      req.requestId,
    )
  })

  app.post(ApiPath.replicatePacketDetailUndo(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(reply, await replicate.projects.undoDetail(auth, id), req.requestId)
  })

  app.delete(ApiPath.replicatePacketDetailFile(':id', ':fileId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id, fileId } = req.params as { id: string; fileId: string }
    return sendSuccess(
      reply,
      await replicate.projects.deleteDetail(auth, id, fileId),
      req.requestId,
    )
  })

  app.get(ApiPath.replicateProducts, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const query = req.query as { q?: string; category?: string; page?: string; pageSize?: string }
    return sendSuccess(
      reply,
      await replicate.projects.listProducts(auth, {
        q: query.q,
        category: query.category,
        page: positiveQuery(query.page),
        pageSize: positiveQuery(query.pageSize),
      }),
      req.requestId,
    )
  })

  app.post(ApiPath.replicateProducts, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const created = await replicate.projects.createProduct(
      auth,
      (req.body ?? {}) as CreateProductRequest,
    )
    return sendSuccess(reply, created, req.requestId, 201)
  })

  app.get(ApiPath.replicateProductPhotos(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(
      reply,
      await replicate.projects.productPhotos(auth, id),
      req.requestId,
    )
  })

  app.get(ApiPath.replicateBrands, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    return sendSuccess(reply, await replicate.projects.listBrands(auth), req.requestId)
  })

  app.post(ApiPath.replicateBrands, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as { name?: string }
    return sendSuccess(
      reply,
      replicate.projects.createBrand(body?.name ?? ''),
      req.requestId,
      201,
    )
  })

  app.get(ApiPath.replicateDetailTemplateCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    return sendSuccess(
      reply,
      await replicate.detailTemplates.categories(auth),
      req.requestId,
    )
  })

  app.post(ApiPath.replicateDetailTemplateCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as { name?: string }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.createCategory(auth, body?.name ?? ''),
      req.requestId,
      201,
    )
  })

  app.patch(ApiPath.replicateDetailTemplateCategory(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { name?: string }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.renameCategory(auth, id, body?.name ?? ''),
      req.requestId,
    )
  })

  app.delete(ApiPath.replicateDetailTemplateCategory(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    await replicate.detailTemplates.removeCategory(auth, id)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.get(ApiPath.replicateDetailTemplates, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const query = req.query as {
      q?: string
      category?: string
      limit?: string
      offset?: string
    }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.list(auth, {
        q: query.q,
        category: query.category,
        limit: positiveQuery(query.limit),
        offset: nonNegativeQuery(query.offset),
      }),
      req.requestId,
    )
  })

  app.get(ApiPath.replicateDetailTemplate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.get(auth, id),
      req.requestId,
    )
  })

  app.post(ApiPath.replicateDetailTemplates, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as {
      packetId?: string
      name?: string
      categoryId?: string | null
      categoryName?: string
      images?: Array<{ objectKey?: string; fileName?: string }>
    }
    if (Array.isArray(body?.images)) {
      return sendSuccess(
        reply,
        await replicate.detailTemplates.createFromUploads(auth, {
          name: body?.name ?? '',
          categoryId: body?.categoryId,
          categoryName: body?.categoryName,
          images: body.images.map((image) => ({
            objectKey: image?.objectKey ?? '',
            ...(image?.fileName != null ? { fileName: image.fileName } : {}),
          })),
        }),
        req.requestId,
        201,
      )
    }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.saveFromPacket(
        auth,
        body?.packetId ?? '',
        body?.name ?? '',
        { categoryId: body?.categoryId, categoryName: body?.categoryName },
      ),
      req.requestId,
      201,
    )
  })

  app.patch(ApiPath.replicateDetailTemplate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { name?: string; categoryId?: string | null }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.update(auth, id, {
        ...(body?.name !== undefined ? { name: body.name } : {}),
        ...(body && 'categoryId' in body ? { categoryId: body.categoryId ?? null } : {}),
      }),
      req.requestId,
    )
  })

  app.delete(ApiPath.replicateDetailTemplate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    await replicate.detailTemplates.remove(auth, id)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.replicateDetailTemplatePackets(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { name?: string }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.startPacket(auth, id, body?.name ?? ''),
      req.requestId,
      201,
    )
  })

  app.post(ApiPath.replicatePacketDetailTemplate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as { templateId?: string }
    return sendSuccess(
      reply,
      await replicate.detailTemplates.replaceOnPacket(
        auth,
        id,
        body?.templateId ?? '',
      ),
      req.requestId,
    )
  })
}

function positiveQuery(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) return undefined
  return Math.floor(parsed)
}

function nonNegativeQuery(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return undefined
  return Math.floor(parsed)
}
