import type { FastifyInstance } from 'fastify'
import { count, desc, sql } from 'drizzle-orm'
import { users, jobs, pointsLedger, templates } from '@vertexidea/db'
import {
  ApiPath,
  type BindPhoneRequest,
  type ChangePasswordRequest,
  type CreateAssetRequest,
  type CreateJobRequest,
  type CreateProductRequest,
  type CreateTemplateRequest,
  type LoginRequest,
  type MarkNotificationsReadRequest,
  type UpdateMeRequest,
  type UpdateProductRequest,
} from '@vertexidea/shared'
import type { AppContext } from '../app-context.js'
import { sendSuccess } from './envelope.js'
import { AppError } from './errors.js'
import {
  getIdempotencyKey,
  requireAuth,
  requireIdempotencyKey,
} from './auth-hook.js'
import { pingPg } from '../infra/pg.js'
import { pingRedis } from '../infra/redis.js'

export async function registerRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.get('/health', async (_req, reply) => {
    return reply.send({ ok: true, service: 'api' })
  })

  app.get('/ready', async (req, reply) => {
    try {
      await pingPg(ctx.pg.sql)
      await pingRedis(ctx.redis)
      return sendSuccess(reply, { ready: true }, req.requestId)
    } catch (err) {
      throw AppError.internal(
        err instanceof Error ? err.message : 'dependencies unavailable',
      )
    }
  })

  app.post(ApiPath.authLogin, async (req, reply) => {
    const body = req.body as LoginRequest
    if (!body?.email?.trim() || !body.password) {
      throw AppError.validation('email and password required')
    }
    const data = await ctx.auth.login(body.email, body.password)
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.authLogout, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    await ctx.auth.logout(auth.tokenHash)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.get(ApiPath.me, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const me = await ctx.auth.toMe(auth.userId)
    return sendSuccess(reply, me, req.requestId)
  })

  app.patch(ApiPath.me, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'PATCH /me'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateMeRequest
    const me = await ctx.auth.updateMe(auth.userId, body)
    const envelope = {
      ok: true as const,
      data: me,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.mePassword, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /me/password'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as ChangePasswordRequest
    await ctx.auth.changePassword(
      auth.userId,
      body.currentPassword,
      body.newPassword,
    )
    const envelope = {
      ok: true as const,
      data: { ok: true as const },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.mePhone, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /me/phone'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as BindPhoneRequest
    const me = await ctx.auth.bindPhone(auth.userId, body.phone, body.code)
    const envelope = {
      ok: true as const,
      data: me,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.mePointsLedger, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as {
      page?: string
      pageSize?: string
      kind?: string
    }
    const page = await ctx.wallet.listLedger(auth.orgId, auth.userId, {
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      kind: q.kind,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.workbenchSummary, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const summary = await ctx.workbench.summary(auth)
    return sendSuccess(reply, summary, req.requestId)
  })

  app.get(ApiPath.notifications, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as { page?: string; pageSize?: string }
    const page = await ctx.notifications.list(auth, {
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.post(ApiPath.notificationsReadAll, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /notifications/read-all'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const result = await ctx.notifications.markRead(auth, { all: true })
    const envelope = {
      ok: true as const,
      data: result,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.notificationRead(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `POST /notifications/${id}/read`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const result = await ctx.notifications.markRead(auth, { ids: [id] })
    const envelope = {
      ok: true as const,
      data: result,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.notifications, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as MarkNotificationsReadRequest
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /notifications'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const result = await ctx.notifications.markRead(auth, body)
    const envelope = {
      ok: true as const,
      data: result,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.jobs, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as Record<string, string | undefined>
    const page = await ctx.jobs.list(auth, {
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      module: q.module,
      feature: q.feature,
      status: q.status,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.job(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const job = await ctx.jobs.get(auth, id)
    return sendSuccess(reply, job, req.requestId)
  })

  app.post(ApiPath.jobs, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /jobs'

    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) {
      return reply.status(cached.status).send(cached.body)
    }

    const body = req.body as CreateJobRequest
    const job = await ctx.jobs.create(auth, body)
    const envelope = {
      ok: true as const,
      data: job,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(`${ApiPath.job(':id')}/events`, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    await ctx.jobs.get(auth, id)
    const lastEventId = resolveLastEventId(req)
    const channel = ctx.sse.channelForJob(id)
    await ctx.sse.subscribe(channel, reply, { lastEventId })
  })

  app.get(ApiPath.events, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const lastEventId = resolveLastEventId(req)
    const channel = ctx.sse.channelForUser(auth.userId)
    await ctx.sse.subscribe(channel, reply, { lastEventId })
  })

  app.get(ApiPath.products, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as Record<string, string | undefined>
    const page = await ctx.products.list(auth, {
      q: q.q,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.product(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const product = await ctx.products.get(auth, id)
    return sendSuccess(reply, product, req.requestId)
  })

  app.post(ApiPath.products, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('Idempotency-Key required')
    const route = 'POST /products'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateProductRequest
    const product = await ctx.products.create(auth, body)
    const envelope = {
      ok: true as const,
      data: product,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.patch(ApiPath.product(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const body = req.body as UpdateProductRequest
    const product = await ctx.products.update(auth, id, body)
    return sendSuccess(reply, product, req.requestId)
  })

  app.get(ApiPath.assets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as Record<string, string | undefined>
    const page = await ctx.assets.list(auth, {
      q: q.q,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      kind: q.kind,
      sort: q.sort,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.asset(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const asset = await ctx.assets.get(auth, id)
    return sendSuccess(reply, asset, req.requestId)
  })

  app.post(ApiPath.assets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /assets'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateAssetRequest
    const asset = await ctx.assets.create(auth, body)
    const envelope = {
      ok: true as const,
      data: asset,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.templates, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as Record<string, string | undefined>
    const page = await ctx.templates.list(auth, {
      q: q.q,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      kind: q.kind,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.template(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const tpl = await ctx.templates.get(auth, id)
    return sendSuccess(reply, tpl, req.requestId)
  })

  app.post(ApiPath.templates, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /templates'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateTemplateRequest
    const tpl = await ctx.templates.create(auth, body)
    const envelope = {
      ok: true as const,
      data: tpl,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.adminOverview, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()

    const [userCount] = await ctx.db.select({ c: count() }).from(users)
    const [activeJobCount] = await ctx.db
      .select({ c: count() })
      .from(jobs)
      .where(
        sql`${jobs.status} in ('queued','running','partial')`,
      )
    const [pendingTemplateCount] = await ctx.db
      .select({ c: count() })
      .from(templates)
    const [ledgerEntryCount] = await ctx.db
      .select({ c: count() })
      .from(pointsLedger)

    return sendSuccess(
      reply,
      {
        userCount: Number(userCount?.c ?? 0),
        activeJobCount: Number(activeJobCount?.c ?? 0),
        pendingTemplateCount: Number(pendingTemplateCount?.c ?? 0),
        ledgerEntryCount: Number(ledgerEntryCount?.c ?? 0),
      },
      req.requestId,
    )
  })

  app.get(ApiPath.adminUsers, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as { page?: string; pageSize?: string }
    const page = Math.max(1, Number(q.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20))
    const rows = await ctx.db.select().from(users).orderBy(desc(users.createdAt))
    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const items = []
    for (const u of slice) {
      const me = await ctx.auth.toMe(u.id)
      items.push({ ...me, status: 'active' as const })
    }
    return sendSuccess(
      reply,
      { items, page, pageSize, total, nextCursor: null },
      req.requestId,
    )
  })

  app.get(ApiPath.adminJobs, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as { page?: string; pageSize?: string }
    const page = Math.max(1, Number(q.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20))
    const rows = await ctx.db.select().from(jobs).orderBy(desc(jobs.createdAt))
    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const items = []
    for (const row of slice) {
      const scope = {
        ...auth,
        orgId: row.orgId,
        projectId: row.projectId,
        userId: row.userId,
      }
      items.push(await ctx.jobs.get(scope, row.id))
    }
    return sendSuccess(
      reply,
      { items, page, pageSize, total, nextCursor: null },
      req.requestId,
    )
  })

  app.get(ApiPath.adminLedger, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const page = await ctx.wallet.listLedger(auth.orgId, auth.userId, {
      page: 1,
      pageSize: 50,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.adminTemplates, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const page = await ctx.templates.list(auth, { page: 1, pageSize: 50 })
    return sendSuccess(
      reply,
      {
        ...page,
        items: page.items.map((t) => ({
          ...t,
          moderation: 'approved' as const,
        })),
      },
      req.requestId,
    )
  })
}

function resolveLastEventId(req: {
  headers: Record<string, unknown>
  query: unknown
}): number {
  const headerRaw = req.headers['last-event-id']
  if (typeof headerRaw === 'string' && headerRaw.trim() !== '') {
    const n = Number(headerRaw)
    if (Number.isFinite(n) && n >= 0) return Math.floor(n)
  }
  const q = req.query as { lastEventId?: string } | undefined
  if (q?.lastEventId != null && q.lastEventId !== '') {
    const n = Number(q.lastEventId)
    if (Number.isFinite(n) && n >= 0) return Math.floor(n)
  }
  return 0
}
