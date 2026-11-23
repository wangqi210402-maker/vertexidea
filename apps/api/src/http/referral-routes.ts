import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import { users } from '@vertexidea/db'
import {
  ApiPath,
  parseReferralRatePercent,
  type UpdateReferralSettingsRequest,
  type UpdateUserReferralRateRequest,
} from '@vertexidea/shared'
import type { AppContext } from '../app-context.js'
import { AppError } from './errors.js'
import { requireAuth, requireIdempotencyKey } from './auth-hook.js'
import { sendSuccess } from './envelope.js'
import { withWriteIdempotency } from './idempotent-write.js'
import {
  getMyReferral,
  listInviteLedger,
  readGlobalReferralRate,
  setGlobalReferralRate,
  setUserReferralRate,
} from '../modules/referral/referral-service.js'

export async function registerReferralRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.get(ApiPath.meReferral, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as { page?: string; inviteePage?: string; q?: string }
    const data = await getMyReferral(ctx.db, auth.userId, {
      ledgerPage: q.page ? Number(q.page) : undefined,
      inviteePage: q.inviteePage ? Number(q.inviteePage) : undefined,
      q: q.q,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.get(ApiPath.adminReferralSettings, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const ratePercent = await readGlobalReferralRate(ctx.db)
    return sendSuccess(reply, { ratePercent }, req.requestId)
  })

  app.patch(ApiPath.adminReferralSettings, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as UpdateReferralSettingsRequest
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'PATCH /admin/referral-settings',
      idemKey,
      req.requestId,
      () => setGlobalReferralRate(ctx.db, body?.ratePercent),
    )
    return reply.status(played.status).send(played.body)
  })

  app.patch(ApiPath.adminUserReferralRate(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const id = (req.params as { id: string }).id
    const body = req.body as UpdateUserReferralRateRequest
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      `PATCH /admin/users/${id}/referral-rate`,
      idemKey,
      req.requestId,
      async () => {
        if (!body || !('ratePercent' in body)) {
          throw AppError.validation('赠送比例须为 0 到 100 的整数')
        }
        if (
          body.ratePercent !== null &&
          parseReferralRatePercent(body.ratePercent) == null
        ) {
          throw AppError.validation('赠送比例须为 0 到 100 的整数')
        }
        await setUserReferralRate(ctx.db, id, body.ratePercent)
        return ctx.auth.toAdminUser(id)
      },
    )
    return reply.status(played.status).send(played.body)
  })

  app.get(ApiPath.adminUserInviteLedger(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const id = (req.params as { id: string }).id
    const q = req.query as { page?: string; pageSize?: string }
    const [user] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, id))
      .limit(1)
    if (!user) throw AppError.notFound('用户不存在')
    const page = await listInviteLedger(
      ctx.db,
      id,
      q.page ? Number(q.page) : undefined,
      q.pageSize ? Number(q.pageSize) : undefined,
    )
    return sendSuccess(reply, page, req.requestId)
  })
}
