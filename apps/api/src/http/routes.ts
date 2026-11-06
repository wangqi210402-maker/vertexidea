import type { FastifyInstance } from 'fastify'
import {
  ApiPath,
  type CreateJobRequest,
  type CreateProductRequest,
  type LoginRequest,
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

  app.get(ApiPath.notifications, async (req, reply) => {
    await requireAuth(ctx, req)
    return sendSuccess(
      reply,
      { items: [], page: 1, pageSize: 20, total: 0, nextCursor: null },
      req.requestId,
    )
  })

  app.get(ApiPath.adminOverview, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    return sendSuccess(
      reply,
      {
        userCount: 2,
        activeJobCount: 0,
        pendingTemplateCount: 0,
        ledgerEntryCount: 1,
      },
      req.requestId,
    )
  })
}

/** Prefer `Last-Event-ID` header; fall back to `lastEventId` query. */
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
