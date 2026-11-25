import type { FastifyInstance } from 'fastify'
import { and, count, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm'
import { users, jobs, templates } from '@vertexidea/db'
import {
  ApiPath,
  type AdminAdjustPointsRequest,
  type AdminModelDebugRequest,
  type AdminResetPasswordRequest,
  type AdminUserStatusRequest,
  type BindEmailRequest,
  type BindPhoneRequest,
  type ChangePasswordRequest,
  type AdminAssignPhoneRequest,
  type CreateAssetRequest,
  type CancelJobRequest,
  type CreateJobBatchRequest,
  type CreateJobRequest,
  RealtimeEventType,
  type PresignUploadRequest,
  type AddProductAssetsRequest,
  type CreateImageSetGroupRequest,
  type CreateImageSetRequest,
  type CreateLibraryCategoryRequest,
  type CreateLibraryGarmentRequest,
  type CreateLibraryModelRequest,
  type CreateLibrarySceneRequest,
  isLibraryCategoryKind,
  type CreateProductCategoryRequest,
  type CreateProductRequest,
  type CreateTemplateRequest,
  type DeleteProductsRequest,
  type ExportDownloadRequest,
  type RegisterImageSetSceneRequest,
  type RegisterImageSetScenesRequest,
  type RegisterLibraryGarmentMediaListRequest,
  type RegisterLibraryGarmentMediaRequest,
  type RegisterLibraryModelSlotRequest,
  type RegisterLibraryModelSlotsRequest,
  type RegisterLibrarySceneMediaListRequest,
  type RegisterLibrarySceneMediaRequest,
  type UpdateImageSetGroupRequest,
  type UpdateImageSetRequest,
  type UpdateImageSetSceneRequest,
  type UpdateLibraryCategoryRequest,
  type UpdateLibraryGarmentRequest,
  type UpdateLibraryModelRequest,
  type UpdateLibrarySceneRequest,
  type UpdateProductAssetRequest,
  type LoginRequest,
  type RegisterRequest,
  type ResetPasswordRequest,
  type SendNewEmailCodeRequest,
  type SendNewPhoneCodeRequest,
  type SendRecoveryCodeRequest,
  type SendEmailCodeRequest,
  type SendSmsCodeRequest,
  type VerifyCurrentEmailRequest,
  type VerifyCurrentPhoneRequest,
  isPublicEmailPurpose,
  isPublicSmsPurpose,
  adminLedgerDayBounds,
  parseAdminLedgerDay,
  JobStatus,
  isModuleId,
  maskCnMobile,
  normalizeCnMobile,
  type UpdateAdminMailSettings,
  type UpdateAdminPaySettings,
  type AdminMailTestRequest,
  type AdminSmsSettings,
  isSmsDeliverMode,
  type MarkNotificationsReadRequest,
  type CreateProxyRequest,
  type ModelModality,
  type ProbeProxyRequest,
  type UpdateChannelModelRequest,
  type UpdateChannelRequest,
  type UpdateMeRequest,
  type UpdateProductRequest,
  type TrimMediaRequest,
  type UpdateProxyRequest,
  type UpsertModelCostRequest,
  type UpsertModelPriceRequest,
  type UpsertProductPriceRequest,
  VertexProductCategory,
  posterObjectKeyCandidates,
} from '@vertexidea/shared'
import { MediaTrimService } from '../modules/catalog/media-trim-service.js'
import { canSignObjectKey } from '../modules/catalog/object-key-access.js'
import { refreshStoredMediaUrls } from '../modules/catalog/refresh-stored-media.js'
import {
  assertTenantObjectKey,
  UPLOAD_MAX_BYTES,
} from '../modules/catalog/upload-service.js'
import type { AppContext } from '../app-context.js'
import { collectAdminOverview } from '../modules/admin/overview.js'
import { collectAdminSystemStatus } from '../modules/system/status.js'
import { loadTimelineOrSynthetic } from '../modules/jobs/lifecycle/index.js'
import { sendSuccess } from './envelope.js'
import { AppError } from './errors.js'
import {
  getIdempotencyKey,
  requireAuth,
  requireIdempotencyKey,
  tryAuth,
} from './auth-hook.js'
import { resolveStillImageThumb } from '../infra/image-thumb.js'
import { thumbEnsureQueue } from '../infra/thumb-ensure-queue.js'
import { pingPg } from '../infra/pg.js'
import { pingRedis } from '../infra/redis.js'
import { readRelease } from '../modules/system/release.js'
import { withWriteIdempotency } from './idempotent-write.js'
import { registerReplicateRoutes } from './replicate-routes.js'
import { hashPassword } from '../modules/identity/auth-service.js'
import { provisionPersonalTenant } from '../modules/identity/provision-user.js'
import { resolveActiveInviter } from '../modules/referral/referral-service.js'
import { registerAccount, registerWithEmail } from '../modules/identity/register-account.js'
import { issueRecoveryCode, resolveRecoveryTarget } from '../modules/identity/recovery-code.js'
import { resetPassword } from '../modules/identity/reset-password.js'
import {
  assertNewPhoneAvailable,
  confirmFirstPhone,
  confirmPhoneChange,
  markPhoneChangeVerified,
  readPhoneChangeTicket,
  rememberNewPhone,
  consumePhoneChangeTicket,
} from '../modules/identity/phone-bind.js'
import {
  assertNewEmailAvailable,
  confirmEmailChange,
  consumeEmailChangeTicket,
  markEmailChangeVerified,
  readEmailChangeTicket,
  rememberNewEmail,
  requireEmail,
} from '../modules/identity/email-bind.js'
import { isPlausibleEmail, normalizeEmail } from '../modules/mail/email.js'
import { requireCnMobile } from '../modules/sms/phone.js'
import { isUniqueViolation } from '../infra/pg-errors.js'
import { registerWalletRoutes } from './wallet-routes.js'
import { registerReferralRoutes } from './referral-routes.js'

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
        err instanceof Error ? err.message : '依赖服务不可用',
      )
    }
  })

  app.get(ApiPath.systemRelease, async (req, reply) => {
    return sendSuccess(reply, await readRelease(), req.requestId)
  })

  app.post(ApiPath.authLogin, async (req, reply) => {
    const body = req.body as LoginRequest
    if (!body?.phone?.trim() || !body.password) {
      throw AppError.validation('手机号和密码不能为空')
    }
    const data = await ctx.auth.login(body.phone, body.password)
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.authSmsCode, async (req, reply) => {
    const body = req.body as SendSmsCodeRequest
    if (!body?.purpose || !isPublicSmsPurpose(body.purpose)) {
      throw AppError.validation('验证码用途不正确')
    }
    const phoneE164 = normalizeCnMobile(body.phone ?? '')
    if (!phoneE164) throw AppError.validation('手机号格式不正确')
    const [user] = await ctx.db
      .select({ id: users.id, accountStatus: users.accountStatus })
      .from(users)
      .where(eq(users.phoneE164, phoneE164))
      .limit(1)
    await ctx.smsCodes.issue({
      phoneE164,
      purpose: body.purpose,
      ip: req.ip || 'unknown',
      accountExists: Boolean(user),
      suspended: user?.accountStatus === 'suspended',
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.authEmailCode, async (req, reply) => {
    const body = req.body as SendEmailCodeRequest
    if (!body?.purpose || !isPublicEmailPurpose(body.purpose)) {
      throw AppError.validation('验证码用途不正确')
    }
    const email = normalizeEmail(body.email ?? '')
    if (!isPlausibleEmail(email)) throw AppError.validation('邮箱格式不正确')
    const [user] = await ctx.db
      .select({ id: users.id, accountStatus: users.accountStatus })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1)
    await ctx.emailCodes.issue({
      email,
      purpose: body.purpose,
      ip: req.ip || 'unknown',
      accountExists: Boolean(user),
      suspended: user?.accountStatus === 'suspended',
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.authRecoveryCode, async (req, reply) => {
    const body = req.body as SendRecoveryCodeRequest
    await issueRecoveryCode(
      {
        account: body?.account ?? '',
        channel: body?.channel,
        ip: req.ip || 'unknown',
      },
      {
        findByPhone: async (phoneE164) => {
          const [row] = await ctx.db
            .select({
              id: users.id,
              accountStatus: users.accountStatus,
              phoneE164: users.phoneE164,
              email: users.email,
            })
            .from(users)
            .where(eq(users.phoneE164, phoneE164))
            .limit(1)
          return row ?? null
        },
        findByEmail: async (email) => {
          const [row] = await ctx.db
            .select({
              id: users.id,
              accountStatus: users.accountStatus,
              phoneE164: users.phoneE164,
              email: users.email,
            })
            .from(users)
            .where(sql`lower(${users.email}) = ${email}`)
            .limit(1)
          return row ?? null
        },
        sendSms: (phoneE164) =>
          ctx.smsCodes.issue({
            phoneE164,
            purpose: 'reset_password',
            ip: req.ip || 'unknown',
            accountExists: true,
          }),
        sendEmail: (email) =>
          ctx.emailCodes.issue({
            email,
            purpose: 'reset_password',
            ip: req.ip || 'unknown',
            accountExists: true,
          }),
      },
    )
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.authRegister, async (req, reply) => {
    const body = req.body as RegisterRequest
    const idemKey = requireIdempotencyKey(req)
    const emailField = body && 'email' in body ? body.email : ''
    const phoneField = body && 'phone' in body ? body.phone : ''
    if (emailField && phoneField) {
      throw AppError.validation('请只使用一种注册方式')
    }
    if (emailField) {
      const email = normalizeEmail(emailField) || 'invalid'
      const played = await withWriteIdempotency(
        ctx.idempotency,
        `email:${email}`,
        'POST /auth/register',
        idemKey,
        req.requestId,
        () =>
          registerWithEmail(
            {
              email: emailField,
              code: body && 'code' in body ? body.code : '',
              password: body?.password ?? '',
              displayName: body?.displayName,
              inviteCode: body?.inviteCode,
            },
            {
              normalize: (value) => {
                const next = normalizeEmail(value)
                return isPlausibleEmail(next) ? next : null
              },
              emailTaken: async (normalized) => {
                const [row] = await ctx.db
                  .select({ id: users.id })
                  .from(users)
                  .where(sql`lower(${users.email}) = ${normalized}`)
                  .limit(1)
                return Boolean(row)
              },
              consumeCode: (normalized, code) =>
                ctx.emailCodes.consume(normalized, 'register', code),
              resolveInviter: (code) => resolveActiveInviter(ctx.db, code),
              provision: async (input) => {
                const passwordHash = await hashPassword(input.password)
                return provisionPersonalTenant(ctx.db, ctx.redis, {
                  email: input.email,
                  passwordHash,
                  displayName: input.displayName,
                  invitedByUserId: input.invitedByUserId,
                })
              },
              issueSession: (userId) => ctx.auth.issueSession(userId),
            },
          ),
      )
      return reply.status(played.status).send(played.body)
    }
    const phoneE164 = normalizeCnMobile(phoneField ?? '') ?? 'invalid'
    const played = await withWriteIdempotency(
      ctx.idempotency,
      `phone:${phoneE164}`,
      'POST /auth/register',
      idemKey,
      req.requestId,
      () =>
        registerAccount(
          {
            phone: phoneField,
            code: body && 'code' in body ? body.code : '',
            password: body?.password ?? '',
            displayName: body?.displayName,
            inviteCode: body?.inviteCode,
          },
          {
          phoneTaken: async (normalized) => {
            const [row] = await ctx.db
              .select({ id: users.id })
              .from(users)
              .where(eq(users.phoneE164, normalized))
              .limit(1)
            return Boolean(row)
          },
          consumeCode: (normalized, code) =>
            ctx.smsCodes.consume(normalized, 'register', code),
          resolveInviter: (code) => resolveActiveInviter(ctx.db, code),
          provision: async (input) => {
            const passwordHash = await hashPassword(input.password)
            return provisionPersonalTenant(ctx.db, ctx.redis, {
              phoneE164: input.phoneE164,
              phoneMasked: maskCnMobile(input.phoneE164),
              passwordHash,
              displayName: input.displayName,
              invitedByUserId: input.invitedByUserId,
            })
          },
          issueSession: (userId) => ctx.auth.issueSession(userId),
        }),
    )
    return reply.status(played.status).send(played.body)
  })

  app.post(ApiPath.authPasswordReset, async (req, reply) => {
    const body = req.body as ResetPasswordRequest
    const idemKey = requireIdempotencyKey(req)
    const accountKey = (body?.account ?? '').trim().toLowerCase() || 'invalid'
    const played = await withWriteIdempotency(
      ctx.idempotency,
      `${body?.channel ?? 'sms'}:${accountKey}`,
      'POST /auth/password/reset',
      idemKey,
      req.requestId,
      async () => {
        await resetPassword(body, {
          resolve: (account, channel) =>
            resolveRecoveryTarget(account, channel, {
              findByPhone: async (phoneE164) => {
                const [row] = await ctx.db
                  .select({
                    id: users.id,
                    accountStatus: users.accountStatus,
                    phoneE164: users.phoneE164,
                    email: users.email,
                  })
                  .from(users)
                  .where(eq(users.phoneE164, phoneE164))
                  .limit(1)
                return row ?? null
              },
              findByEmail: async (email) => {
                const [row] = await ctx.db
                  .select({
                    id: users.id,
                    accountStatus: users.accountStatus,
                    phoneE164: users.phoneE164,
                    email: users.email,
                  })
                  .from(users)
                  .where(sql`lower(${users.email}) = ${email}`)
                  .limit(1)
                return row ?? null
              },
            }),
          consumeCode: (subject, channel, code) =>
            channel === 'sms'
              ? ctx.smsCodes.consume(subject, 'reset_password', code)
              : ctx.emailCodes.consume(subject, 'reset_password', code),
          setPassword: (userId, newPassword) =>
            ctx.auth.adminResetPassword(userId, newPassword),
          revokeSessions: (userId) => ctx.auth.revokeUserSessions(userId),
        })
        return { ok: true as const }
      },
    )
    return reply.status(played.status).send(played.body)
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

  app.get(ApiPath.replicaSession, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const session = await ctx.auth.toReplicaSession(auth)
    return sendSuccess(reply, session, req.requestId)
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

  app.post(ApiPath.mePhoneChallenge, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const [user] = await ctx.db
      .select({ phoneE164: users.phoneE164, phoneBound: users.phoneBound })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    if (!user?.phoneBound || !user.phoneE164) {
      throw AppError.validation('当前账号未绑定手机号')
    }
    await ctx.smsCodes.issue({
      phoneE164: user.phoneE164,
      purpose: 'change_current',
      ip: req.ip || 'unknown',
      accountExists: true,
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.mePhoneChallengeVerify, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as VerifyCurrentPhoneRequest
    const [user] = await ctx.db
      .select({ phoneE164: users.phoneE164 })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    if (!user?.phoneE164) throw AppError.validation('当前账号未绑定手机号')
    const ok = await ctx.smsCodes.consume(
      user.phoneE164,
      'change_current',
      body?.code ?? '',
    )
    if (!ok) throw AppError.validation('验证码错误或已过期')
    await markPhoneChangeVerified(ctx.redis, auth.userId)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.mePhoneCode, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as SendNewPhoneCodeRequest
    const [current] = await ctx.db
      .select({ phoneE164: users.phoneE164 })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    const firstBind = !current?.phoneE164
    if (!firstBind) {
      const ticket = await readPhoneChangeTicket(ctx.redis, auth.userId)
      if (!ticket) throw AppError.validation('请先验证当前手机号')
    }
    const next = requireCnMobile(body?.phone ?? '')
    const [owner] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phoneE164, next))
      .limit(1)
    assertNewPhoneAvailable({
      currentE164: current?.phoneE164 ?? null,
      nextE164: next,
      taken: Boolean(owner) && owner?.id !== auth.userId,
    })
    if (!firstBind) await rememberNewPhone(ctx.redis, auth.userId, next)
    await ctx.smsCodes.issue({
      phoneE164: next,
      purpose: 'change_new',
      ip: req.ip || 'unknown',
      accountExists: false,
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.mePhone, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /me/phone'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as BindPhoneRequest
    const [currentPhone] = await ctx.db
      .select({ phoneE164: users.phoneE164 })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    let me
    try {
      if (!currentPhone?.phoneE164) {
        me = await confirmFirstPhone(
          { userId: auth.userId, phone: body?.phone ?? '', code: body?.code ?? '' },
          {
            consumeCode: (phoneE164, code) =>
              ctx.smsCodes.consume(phoneE164, 'change_new', code),
            setPhone: (userId, phoneE164) => ctx.auth.setPhone(userId, phoneE164),
            revokeOtherSessions: (userId) =>
              ctx.auth.revokeUserSessions(userId, auth.tokenHash),
          },
        )
      } else {
        me = await confirmPhoneChange(
          { userId: auth.userId, phone: body?.phone ?? '', code: body?.code ?? '' },
          {
            readTicket: (userId) => readPhoneChangeTicket(ctx.redis, userId),
            consumeTicket: async (userId) => {
              await consumePhoneChangeTicket(ctx.redis, userId)
            },
            consumeCode: (phoneE164, code) =>
              ctx.smsCodes.consume(phoneE164, 'change_new', code),
            setPhone: (userId, phoneE164) => ctx.auth.setPhone(userId, phoneE164),
            revokeOtherSessions: (userId) =>
              ctx.auth.revokeUserSessions(userId, auth.tokenHash),
          },
        )
      }
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.validation('该手机号无法使用')
      throw err
    }
    const envelope = {
      ok: true as const,
      data: me,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.meEmailChallenge, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const [user] = await ctx.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    if (!user?.email) throw AppError.validation('当前账号未绑定邮箱')
    await ctx.emailCodes.issue({
      email: user.email,
      purpose: 'change_current',
      ip: req.ip || 'unknown',
      accountExists: true,
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.meEmailChallengeVerify, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as VerifyCurrentEmailRequest
    const [user] = await ctx.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    if (!user?.email) throw AppError.validation('当前账号未绑定邮箱')
    const ok = await ctx.emailCodes.consume(
      user.email,
      'change_current',
      body?.code ?? '',
    )
    if (!ok) throw AppError.validation('验证码错误或已过期')
    await markEmailChangeVerified(ctx.redis, auth.userId)
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.meEmailCode, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as SendNewEmailCodeRequest
    const [current] = await ctx.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    const firstBind = !current?.email
    if (!firstBind) {
      const ticket = await readEmailChangeTicket(ctx.redis, auth.userId)
      if (!ticket) throw AppError.validation('请先验证当前邮箱')
    }
    const next = requireEmail(body?.email ?? '')
    const [owner] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${next}`)
      .limit(1)
    assertNewEmailAvailable({
      currentEmail: current?.email ?? null,
      nextEmail: next,
      taken: Boolean(owner) && owner?.id !== auth.userId,
    })
    if (!firstBind) await rememberNewEmail(ctx.redis, auth.userId, next)
    await ctx.emailCodes.issue({
      email: next,
      purpose: 'change_new',
      ip: req.ip || 'unknown',
      accountExists: false,
    })
    return sendSuccess(reply, { ok: true as const }, req.requestId)
  })

  app.post(ApiPath.meEmail, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /me/email'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as BindEmailRequest
    const [current] = await ctx.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
    let me
    try {
      me = await confirmEmailChange(
        {
          userId: auth.userId,
          email: body?.email ?? '',
          code: body?.code ?? '',
          firstBind: !current?.email,
        },
        {
          readTicket: (userId) => readEmailChangeTicket(ctx.redis, userId),
          consumeTicket: async (userId) => {
            await consumeEmailChangeTicket(ctx.redis, userId)
          },
          consumeCode: (email, code) =>
            ctx.emailCodes.consume(email, 'change_new', code),
          setEmail: (userId, email) => ctx.auth.setEmail(userId, email),
          revokeOtherSessions: (userId) =>
            ctx.auth.revokeUserSessions(userId, auth.tokenHash),
        },
      )
    } catch (err) {
      if (isUniqueViolation(err)) throw AppError.validation('该邮箱无法使用')
      throw err
    }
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
      rangeDays?: string
    }
    const page = await ctx.wallet.listLedger(auth.orgId, auth.userId, {
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      kind: q.kind,
      rangeDays: q.rangeDays ? Number(q.rangeDays) : undefined,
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

  // Guest preview (A12): public read-only catalog — no Bearer required.
  app.get(ApiPath.catalogModels, async (req, reply) => {
    const q = req.query as { modality?: string }
    const modality = q.modality as ModelModality | undefined
    const items = await ctx.channels.listAvailableModels(modality)
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.get(ApiPath.catalogProducts, async (req, reply) => {
    const q = req.query as { category?: string }
    if (
      q.category &&
      q.category !== VertexProductCategory.VertexImagine
    ) {
      throw AppError.validation('分类无效')
    }
    const rows = await ctx.productPricing.listByCategory(
      VertexProductCategory.VertexImagine,
    )
    const items = rows
      .filter((r) => r.enabled)
      .map((r) => ({
        code: r.code,
        category: r.category,
        name: r.name,
        points: r.points,
        tiers: (() => {
          if (r.flat) return null
          const tiers: Record<string, number> = {}
          for (const tier of r.tiers) {
            if (tier.points != null) tiers[tier.resolution] = tier.points
          }
          return Object.keys(tiers).length > 0 ? tiers : null
        })(),
        billUnit: r.billUnit,
      }))
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.get(ApiPath.catalogProductSets, async (req, reply) => {
    const q = req.query as { group?: string; q?: string }
    const data = await ctx.productSets.list({
      group: q.group,
      q: q.q,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.get(ApiPath.catalogProductSet(':group', ':id'), async (req, reply) => {
    const { group, id } = req.params as { group: string; id: string }
    const q = req.query as { preview?: string }
    const preview =
      q.preview === '1' || q.preview === 'true' || q.preview === 'yes'
    const data = await ctx.productSets.get(
      decodeURIComponent(group),
      decodeURIComponent(id),
      { preview },
    )
    return sendSuccess(reply, data, req.requestId)
  })

  /** Shared system video templates for the videogen wall — guest-readable (A12). */
  app.get(ApiPath.catalogVideoTemplates, async (req, reply) => {
    const q = req.query as Record<string, string | undefined>
    const data = await ctx.templates.listSharedVideoCatalog({
      q: q.q,
      category: q.category,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, data, req.requestId)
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
      q: q.q,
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

  app.post(ApiPath.jobsBatches, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /jobs/batches'

    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) {
      return reply.status(cached.status).send(cached.body)
    }

    const body = req.body as CreateJobBatchRequest
    const job = await ctx.jobs.createBatch(auth, body)
    const envelope = {
      ok: true as const,
      data: job,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.jobCancel(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `POST /jobs/${id}/cancel`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) {
      return reply.status(cached.status).send(cached.body)
    }
    const body = (req.body ?? {}) as CancelJobRequest
    const result = await ctx.jobs.cancel(auth, id, {
      forfeit: body.forfeit === true,
    })
    if (result.outcome === 'cancelled') {
      const event = {
        type: RealtimeEventType.JobProgress,
        jobId: id,
        projectId: auth.projectId,
        payload: { progress: 0 },
      }
      try {
        await ctx.sse.publish(ctx.sse.channelForJob(id), event)
        await ctx.sse.publish(ctx.sse.channelForUser(auth.userId), event)
      } catch (err) {
        console.error(`[jobs] cancel notify ${id}`, err)
      }
    }
    const envelope = {
      ok: true as const,
      data: result,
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
      category: q.category,
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.product(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const product = await ctx.products.getDetail(auth, id)
    return sendSuccess(reply, product, req.requestId)
  })

  app.post(ApiPath.products, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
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

  app.post(ApiPath.productAssets(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
    const { id } = req.params as { id: string }
    const route = `POST /products/${id}/assets`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as AddProductAssetsRequest
    const product = await ctx.products.addAssets(auth, id, body?.assets ?? [])
    const envelope = {
      ok: true as const,
      data: product,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.patch(ApiPath.productAsset(':id', ':assetId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id, assetId } = req.params as { id: string; assetId: string }
    const body = req.body as UpdateProductAssetRequest
    const product = await ctx.products.updateAsset(auth, id, assetId, body ?? {})
    return sendSuccess(reply, product, req.requestId)
  })

  app.delete(ApiPath.productAsset(':id', ':assetId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
    const { id, assetId } = req.params as { id: string; assetId: string }
    const route = `DELETE /products/${id}/assets/${assetId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const product = await ctx.products.deleteAsset(auth, id, assetId)
    const envelope = {
      ok: true as const,
      data: product,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.productCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const items = await ctx.products.listCategories(auth)
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.post(ApiPath.productCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
    const route = 'POST /product-categories'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateProductCategoryRequest
    const category = await ctx.products.createCategory(auth, body?.name ?? '')
    const envelope = {
      ok: true as const,
      data: category,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.productCategory(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
    const { id } = req.params as { id: string }
    const route = `DELETE /product-categories/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    await ctx.products.deleteCategory(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.imageSetGroups, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const items = await ctx.imageSets.listGroups(auth)
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.post(ApiPath.imageSetGroups, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /image-set-groups'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateImageSetGroupRequest
    const group = await ctx.imageSets.createGroup(auth, body ?? { name: '' })
    const envelope = {
      ok: true as const,
      data: group,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.patch(ApiPath.imageSetGroup(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `PATCH /image-set-groups/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateImageSetGroupRequest
    const group = await ctx.imageSets.updateGroup(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: group,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.imageSetGroup(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `DELETE /image-set-groups/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    await ctx.imageSets.deleteGroup(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.imageSets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as { groupId?: string; q?: string }
    const data = await ctx.imageSets.list(auth, {
      groupId: q.groupId,
      q: q.q,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.imageSets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /image-sets'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateImageSetRequest
    const set = await ctx.imageSets.create(auth, body)
    const envelope = {
      ok: true as const,
      data: set,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.imageSet(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const set = await ctx.imageSets.get(auth, id)
    return sendSuccess(reply, set, req.requestId)
  })

  app.patch(ApiPath.imageSet(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `PATCH /image-sets/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateImageSetRequest
    const set = await ctx.imageSets.update(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: set,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.imageSet(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `DELETE /image-sets/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    await ctx.imageSets.delete(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.imageSetScenes(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `POST /image-sets/${id}/scenes`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as
      | RegisterImageSetScenesRequest
      | RegisterImageSetSceneRequest
    const set = await ctx.imageSets.registerScenes(auth, id, body)
    const envelope = {
      ok: true as const,
      data: set,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.patch(ApiPath.imageSetScene(':id', ':sceneId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id, sceneId } = req.params as { id: string; sceneId: string }
    const route = `PATCH /image-sets/${id}/scenes/${sceneId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateImageSetSceneRequest
    const set = await ctx.imageSets.updateScene(auth, id, sceneId, body ?? {})
    const envelope = {
      ok: true as const,
      data: set,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.imageSetScene(':id', ':sceneId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id, sceneId } = req.params as { id: string; sceneId: string }
    const route = `DELETE /image-sets/${id}/scenes/${sceneId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const set = await ctx.imageSets.deleteScene(auth, id, sceneId)
    const envelope = {
      ok: true as const,
      data: set,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  // --- Library (categories + models + garments + scenes) --------------------

  app.get(ApiPath.libraryCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as { kind?: string }
    const kind = String(q.kind ?? '').trim()
    if (!isLibraryCategoryKind(kind)) {
      throw AppError.validation('类型须为 model、garment 或 scene')
    }
    const data = await ctx.library.listCategories(auth, kind)
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.libraryCategories, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /library/categories'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as CreateLibraryCategoryRequest
    const category = await ctx.library.createCategory(
      auth,
      body ?? { kind: 'model', name: '' },
    )
    const envelope = {
      ok: true as const,
      data: category,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 201, envelope)
    return reply.status(201).send(envelope)
  })

  app.patch(ApiPath.libraryCategory(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `PATCH /library/categories/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as UpdateLibraryCategoryRequest
    const category = await ctx.library.updateCategory(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: category,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.libraryCategory(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `DELETE /library/categories/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    await ctx.library.deleteCategory(auth, id)
    const envelope = {
      ok: true as const,
      data: { deleted: id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.libraryModels, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as {
      q?: string
      ready?: string
      categoryId?: string
      uncategorized?: string
      page?: string
      pageSize?: string
    }
    const data = await ctx.library.listModels(auth, {
      q: q.q,
      ready:
        q.ready === 'true' ? true : q.ready === 'false' ? false : undefined,
      categoryId: q.categoryId,
      uncategorized: q.uncategorized === 'true' || q.uncategorized === '1',
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.libraryModels, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /library/models'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as CreateLibraryModelRequest
    const model = await ctx.library.createModel(auth, body ?? { name: '' })
    const envelope = {
      ok: true as const,
      data: model,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 201, envelope)
    return reply.status(201).send(envelope)
  })

  app.get(ApiPath.libraryModel(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const model = await ctx.library.getModel(auth, id)
    return sendSuccess(reply, model, req.requestId)
  })

  app.patch(ApiPath.libraryModel(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PATCH /library/models/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as UpdateLibraryModelRequest
    const model = await ctx.library.updateModel(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: model,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.libraryModel(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `DELETE /library/models/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    await ctx.library.deleteModel(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.put(ApiPath.libraryModelSlots(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PUT /library/models/${id}/slots`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as
      | RegisterLibraryModelSlotsRequest
      | RegisterLibraryModelSlotRequest
    const model = await ctx.library.putModelSlots(auth, id, body)
    // Model portraits only — register / refresh Seedance private-avatar.
    try {
      const { ensureSeedanceAvatar } = await import(
        '../modules/channels/apimart/seedance-private-avatar.js'
      )
      const identitySlots = model.slots.filter((s) => s.role === 'identity')
      const toEnsure =
        identitySlots.length > 0 ? identitySlots : model.slots.slice(0, 1)
      for (const slot of toEnsure) {
        await ensureSeedanceAvatar({
          db: ctx.db,
          objects: ctx.objects,
          channels: ctx.channels,
          orgId: auth.orgId,
          projectId: auth.projectId,
          slotId: slot.id,
          signedTtlSec: ctx.config.SIGNED_URL_TTL_SEC,
        })
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Seedance 人像认证失败'
      throw AppError.validation(message)
    }
    const refreshed = await ctx.library.getModel(auth, id)
    const envelope = {
      ok: true as const,
      data: refreshed,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.libraryGarments, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as {
      q?: string
      ready?: string
      categoryId?: string
      uncategorized?: string
      page?: string
      pageSize?: string
    }
    const data = await ctx.library.listGarments(auth, {
      q: q.q,
      ready:
        q.ready === 'true' ? true : q.ready === 'false' ? false : undefined,
      categoryId: q.categoryId,
      uncategorized: q.uncategorized === 'true' || q.uncategorized === '1',
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.libraryGarments, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /library/garments'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as CreateLibraryGarmentRequest
    const garment = await ctx.library.createGarment(auth, body ?? { name: '' })
    const envelope = {
      ok: true as const,
      data: garment,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 201, envelope)
    return reply.status(201).send(envelope)
  })

  app.get(ApiPath.libraryGarment(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const garment = await ctx.library.getGarment(auth, id)
    return sendSuccess(reply, garment, req.requestId)
  })

  app.patch(ApiPath.libraryGarment(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PATCH /library/garments/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as UpdateLibraryGarmentRequest
    const garment = await ctx.library.updateGarment(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: garment,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.libraryGarment(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `DELETE /library/garments/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    await ctx.library.deleteGarment(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.put(ApiPath.libraryGarmentMedia(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PUT /library/garments/${id}/media`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as
      | RegisterLibraryGarmentMediaListRequest
      | RegisterLibraryGarmentMediaRequest
    const garment = await ctx.library.putGarmentMedia(auth, id, body)
    const envelope = {
      ok: true as const,
      data: garment,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.libraryScenes, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as {
      q?: string
      ready?: string
      categoryId?: string
      uncategorized?: string
      page?: string
      pageSize?: string
    }
    const data = await ctx.library.listScenes(auth, {
      q: q.q,
      ready:
        q.ready === 'true' ? true : q.ready === 'false' ? false : undefined,
      categoryId: q.categoryId,
      uncategorized: q.uncategorized === 'true' || q.uncategorized === '1',
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
    })
    return sendSuccess(reply, data, req.requestId)
  })

  app.post(ApiPath.libraryScenes, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /library/scenes'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as CreateLibrarySceneRequest
    const scene = await ctx.library.createScene(auth, body ?? { name: '' })
    const envelope = {
      ok: true as const,
      data: scene,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 201, envelope)
    return reply.status(201).send(envelope)
  })

  app.get(ApiPath.libraryScene(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const scene = await ctx.library.getScene(auth, id)
    return sendSuccess(reply, scene, req.requestId)
  })

  app.patch(ApiPath.libraryScene(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PATCH /library/scenes/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as UpdateLibrarySceneRequest
    const scene = await ctx.library.updateScene(auth, id, body ?? {})
    const envelope = {
      ok: true as const,
      data: scene,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.libraryScene(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `DELETE /library/scenes/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    await ctx.library.deleteScene(auth, id)
    const envelope = {
      ok: true as const,
      data: { id },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.put(ApiPath.librarySceneMedia(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `PUT /library/scenes/${id}/media`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const body = req.body as
      | RegisterLibrarySceneMediaListRequest
      | RegisterLibrarySceneMediaRequest
    const scene = await ctx.library.putSceneMedia(auth, id, body)
    const envelope = {
      ok: true as const,
      data: scene,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.products, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = getIdempotencyKey(req)
    if (!idemKey) throw AppError.validation('缺少幂等键 Idempotency-Key')
    const route = 'DELETE /products'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as DeleteProductsRequest
    const result = await ctx.products.deleteMany(auth, body?.ids ?? [])
    const envelope = {
      ok: true as const,
      data: result,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  /** Authenticated object download (tenant ACL) for product zip / single save. */
  app.post(ApiPath.exportsDownload, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as ExportDownloadRequest
    const objectKey = String(body?.objectKey ?? '').trim()
    if (!objectKey) throw AppError.validation('缺少对象键')
    assertTenantObjectKey(auth, objectKey)
    const obj = await ctx.objects.getObject(objectKey)
    const filename = sanitizeDownloadFilename(
      body?.filename?.trim() || objectKey.split('/').pop() || 'download.bin',
    )
    const contentType = obj.contentType || 'application/octet-stream'
    return reply
      .header('Content-Type', contentType)
      .header(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      )
      .header('Cache-Control', 'private, no-store')
      .send(obj.body)
  })

  /**
   * Re-sign object keys for UI preview (jobs detail refs, etc.).
   * Prefers sibling `.thumb.webp` when present. Missing still thumbs are
   * enqueued on ThumbEnsureQueue (bounded async) — never bulk-await sharp here.
   * Allowed: tenant keys, shared `templates/`, catalog `aicgy/`,
   * shared library portraits under `system/library/`.
   * Unknown / out-of-scope keys are skipped (do not fail the whole batch).
   */
  app.post(ApiPath.mediaSignGets, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as { objectKeys?: unknown }
    const raw = Array.isArray(body?.objectKeys) ? body.objectKeys : []
    const keys = [
      ...new Set(
        raw
          .filter((k): k is string => typeof k === 'string')
          .map((k) => k.trim())
          .filter(Boolean),
      ),
    ].slice(0, 40)

    const ttl = ctx.config.SIGNED_URL_TTL_SEC
    const items: Array<{
      objectKey: string
      url: string
      thumbUrl: string | null
    }> = []
    /** At most one sync ensure per request so first paint can heal without blocking. */
    let syncEnsureBudget = 1

    for (const objectKey of keys) {
      if (!canSignObjectKey(objectKey, auth)) continue

      let url: string
      try {
        url = await ctx.objects.getSignedUrl(objectKey, ttl)
      } catch {
        continue
      }

      let thumbUrl: string | null = null
      const head = ctx.objects.exists?.bind(ctx.objects)
      for (const posterKey of posterObjectKeyCandidates(objectKey)) {
        if (head) {
          const ok = await head(posterKey)
          if (!ok) continue
        }
        try {
          thumbUrl = await ctx.objects.getSignedUrl(posterKey, ttl)
          break
        } catch {
          thumbUrl = null
        }
      }
      if (!thumbUrl) {
        if (syncEnsureBudget > 0) {
          syncEnsureBudget -= 1
          const ensured = await resolveStillImageThumb(
            ctx.objects,
            objectKey,
            null,
          )
          if (ensured) {
            try {
              thumbUrl = await ctx.objects.getSignedUrl(ensured, ttl)
            } catch {
              thumbUrl = null
            }
          }
        }
        if (!thumbUrl) {
          thumbEnsureQueue.enqueue(ctx.objects, objectKey)
        }
      }
      items.push({ objectKey, url, thumbUrl })
    }

    return sendSuccess(reply, { items }, req.requestId)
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

  app.get(ApiPath.generatedMedia, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as Record<string, string | undefined>
    const pageNum = q.page ? Number(q.page) : undefined
    const pageSize = q.pageSize ? Number(q.pageSize) : undefined
    const page = await ctx.jobs.listGeneratedMedia(auth, {
      q: q.q,
      page: pageNum,
      pageSize,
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

  app.delete(ApiPath.asset(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const { id } = req.params as { id: string }
    const route = `DELETE /assets/${id}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const data = await ctx.assets.delete(auth, id)
    const envelope = {
      ok: true as const,
      data,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.uploadsPresign, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const body = req.body as PresignUploadRequest
    if (!body?.contentType) {
      throw AppError.validation('缺少 Content-Type')
    }
    const data = await ctx.uploads.presign(auth, body)
    return sendSuccess(reply, data, req.requestId)
  })

  app.put(
    ApiPath.uploadsPut,
    { bodyLimit: UPLOAD_MAX_BYTES },
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      const q = req.query as { key?: string }
      if (!q.key?.trim()) throw AppError.validation('缺少键')
      const raw = req.body
      const buf = Buffer.isBuffer(raw)
        ? raw
        : raw instanceof Uint8Array
          ? Buffer.from(raw)
          : Buffer.from(
              typeof raw === 'string' ? raw : JSON.stringify(raw ?? ''),
            )
      const contentType =
        typeof req.headers['content-type'] === 'string'
          ? req.headers['content-type']
          : 'application/octet-stream'
      const data = await ctx.uploads.putProxy(
        auth,
        q.key.trim(),
        buf,
        contentType,
      )
      return sendSuccess(reply, data, req.requestId)
    },
  )

  app.post(ApiPath.mediaTrim, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as TrimMediaRequest
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'POST /media/trim',
      idemKey,
      req.requestId,
      () =>
        new MediaTrimService(
          ctx.objects,
          ctx.assets,
          ctx.templates,
          ctx.channels,
        ).trim(auth, body),
    )
    return reply.status(played.status).send(played.body)
  })

  app.get(ApiPath.templates, async (req, reply) => {
    const q = req.query as Record<string, string | undefined>
    const auth = await tryAuth(ctx, req)
    const page = auth
      ? await ctx.templates.list(auth, {
          q: q.q,
          page: q.page ? Number(q.page) : undefined,
          pageSize: q.pageSize ? Number(q.pageSize) : undefined,
          kind: q.kind,
          origin: q.origin,
        })
      : await ctx.templates.listPublicSystem({
          q: q.q,
          page: q.page ? Number(q.page) : undefined,
          pageSize: q.pageSize ? Number(q.pageSize) : undefined,
          kind: q.kind,
        })
    return sendSuccess(reply, page, req.requestId)
  })

  app.get(ApiPath.template(':id'), async (req, reply) => {
    const { id } = req.params as { id: string }
    const auth = await tryAuth(ctx, req)
    const tpl = auth
      ? await ctx.templates.get(auth, id)
      : await ctx.templates.getPublicSystem(id)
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

    const overview = await collectAdminOverview(ctx.db)
    return sendSuccess(reply, overview, req.requestId)
  })

  app.get(ApiPath.adminSystemStatus, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const status = await collectAdminSystemStatus({
      sql: ctx.pg.sql,
      redis: ctx.redis,
      objects: ctx.objects,
      jobQueue: ctx.jobQueue,
      db: ctx.db,
      sseConnections: () => ctx.sse.connectionStats(),
      httpConnections: () =>
        new Promise((resolve) => {
          app.server.getConnections((err, count) => {
            resolve(err ? null : count)
          })
        }),
    })
    return sendSuccess(reply, status, req.requestId)
  })

  app.get(ApiPath.adminPay, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const settings = await ctx.paySettings.getPublic()
    return sendSuccess(reply, settings, req.requestId)
  })

  app.put(ApiPath.adminPay, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as UpdateAdminPaySettings
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'PUT /admin/pay',
      idemKey,
      req.requestId,
      () => ctx.paySettings.update(body),
    )
    return reply.status(played.status).send(played.body)
  })

  app.get(ApiPath.adminMail, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const settings = await ctx.mail.getPublic()
    return sendSuccess(reply, settings, req.requestId)
  })

  app.put(ApiPath.adminMail, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as UpdateAdminMailSettings
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'PUT /admin/mail',
      idemKey,
      req.requestId,
      () => ctx.mail.update(body),
    )
    return reply.status(played.status).send(played.body)
  })

  app.get(ApiPath.adminSms, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const mode = await ctx.smsSettings.getMode()
    return sendSuccess(reply, { mode } satisfies AdminSmsSettings, req.requestId)
  })

  app.put(ApiPath.adminSms, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as { mode?: string }
    if (!body?.mode || !isSmsDeliverMode(body.mode)) {
      throw AppError.validation('短信通道不正确')
    }
    const mode = body.mode
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'PUT /admin/sms',
      idemKey,
      req.requestId,
      () => ctx.smsSettings.setMode(mode),
    )
    return reply.status(played.status).send(played.body)
  })

  app.post(ApiPath.adminMailTest, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const body = req.body as AdminMailTestRequest
    const played = await withWriteIdempotency(
      ctx.idempotency,
      auth.userId,
      'POST /admin/mail/test',
      idemKey,
      req.requestId,
      async () => {
        await ctx.mail.sendTest(body?.to ?? '')
        return { ok: true as const }
      },
    )
    return reply.status(played.status).send(played.body)
  })

  app.get(ApiPath.adminUsers, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as { page?: string; pageSize?: string; q?: string }
    const page = Math.max(1, Number(q.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20))
    const search = (q.q ?? '').trim().toLowerCase()
    let rows = await ctx.db.select().from(users).orderBy(desc(users.createdAt))
    if (search) {
      rows = rows.filter(
        (u) =>
          u.displayName.toLowerCase().includes(search) ||
          (u.email ?? '').toLowerCase().includes(search) ||
          (u.phoneMasked ?? '').includes(search) ||
          (u.phoneE164 ?? '').includes(search) ||
          u.id.toLowerCase().includes(search),
      )
    }
    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const items = []
    for (const u of slice) {
      items.push(await ctx.auth.toAdminUser(u.id))
    }
    return sendSuccess(
      reply,
      { items, page, pageSize, total, nextCursor: null },
      req.requestId,
    )
  })

  app.patch(ApiPath.adminUserStatus(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const id = (req.params as { id: string }).id
    const route = `PATCH /admin/users/${id}/status`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as AdminUserStatusRequest
    const row = await ctx.auth.setAccountStatus(
      auth.userId,
      id,
      body?.status,
    )
    const envelope = {
      ok: true as const,
      data: row,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.adminUserPassword(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const id = (req.params as { id: string }).id
    const route = `POST /admin/users/${id}/password`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as AdminResetPasswordRequest
    await ctx.auth.adminResetPassword(id, body?.newPassword)
    const envelope = {
      ok: true as const,
      data: { ok: true as const },
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.adminUserPhone(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const id = (req.params as { id: string }).id
    const route = `POST /admin/users/${id}/phone`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as AdminAssignPhoneRequest
    const phoneE164 = requireCnMobile(body?.phone ?? '')
    const [owner] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phoneE164, phoneE164))
      .limit(1)
    if (owner && owner.id !== id) {
      throw AppError.conflict('该手机号已绑定其他账号')
    }
    let row
    try {
      await ctx.auth.setPhone(id, phoneE164)
      row = await ctx.auth.toAdminUser(id)
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw AppError.conflict('该手机号已绑定其他账号')
      }
      throw err
    }
    const envelope = {
      ok: true as const,
      data: row,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.adminUserPoints(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const id = (req.params as { id: string }).id
    const route = `POST /admin/users/${id}/points`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as AdminAdjustPointsRequest
    const scope = await ctx.auth.resolveDefaultScope(id)
    await ctx.wallet.adminAdjustPoints({
      orgId: scope.orgId,
      userId: id,
      delta: body?.delta,
      reason: body?.reason ?? '',
    })
    const row = await ctx.auth.toAdminUser(id)
    const envelope = {
      ok: true as const,
      data: row,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.adminJobs, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as {
      page?: string
      pageSize?: string
      q?: string
      from?: string
      to?: string
      status?: string
      module?: string
    }
    const page = Math.max(1, Number(q.page) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20))
    const needle = (q.q ?? '').trim()
    const pattern = needle.length > 0 ? `%${needle}%` : null
    const status = (Object.values(JobStatus) as string[]).includes(q.status ?? '')
      ? q.status
      : undefined
    const moduleId = q.module && isModuleId(q.module) ? q.module : undefined
    const bounds = adminLedgerDayBounds(
      parseAdminLedgerDay(q.from),
      parseAdminLedgerDay(q.to),
    )

    const filters = []
    if (pattern) {
      filters.push(
        or(
          ilike(jobs.id, pattern),
          ilike(jobs.module, pattern),
          ilike(jobs.feature, pattern),
          ilike(users.displayName, pattern),
          ilike(users.phoneMasked, pattern),
          ilike(users.email, pattern),
          ilike(users.phoneE164, pattern),
        ),
      )
    }
    if (bounds.start) filters.push(gte(jobs.updatedAt, bounds.start))
    if (bounds.end) filters.push(lt(jobs.updatedAt, bounds.end))
    if (status) filters.push(eq(jobs.status, status))
    if (moduleId) filters.push(eq(jobs.module, moduleId))
    const where = filters.length > 0 ? and(...filters) : undefined

    const baseQuery = ctx.db
      .select({
        job: jobs,
        userDisplayName: users.displayName,
        userPhoneMasked: users.phoneMasked,
        userEmail: users.email,
      })
      .from(jobs)
      .innerJoin(users, eq(users.id, jobs.userId))

    const rows = await (where ? baseQuery.where(where) : baseQuery).orderBy(
      desc(jobs.updatedAt),
    )

    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const items = []
    for (const row of slice) {
      const scope = {
        ...auth,
        orgId: row.job.orgId,
        projectId: row.job.projectId,
        userId: row.job.userId,
      }
      const job = await ctx.jobs.get(scope, row.job.id)
      items.push({
        ...job,
        userId: row.job.userId,
        userDisplayName: row.userDisplayName,
        userPhoneMasked: row.userPhoneMasked,
        userEmail: row.userEmail,
      })
    }
    return sendSuccess(
      reply,
      { items, page, pageSize, total, nextCursor: null },
      req.requestId,
    )
  })

  app.get(ApiPath.adminJobDetail(':jobId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const { jobId } = req.params as { jobId: string }
    const [row] = await ctx.db
      .select({
        job: jobs,
        userDisplayName: users.displayName,
        userPhoneMasked: users.phoneMasked,
        userEmail: users.email,
      })
      .from(jobs)
      .innerJoin(users, eq(users.id, jobs.userId))
      .where(eq(jobs.id, jobId))
      .limit(1)
    if (!row) throw AppError.notFound('任务不存在')
    const scope = {
      ...auth,
      orgId: row.job.orgId,
      projectId: row.job.projectId,
      userId: row.job.userId,
    }
    const job = await ctx.jobs.get(scope, row.job.id)
    const input = await refreshStoredMediaUrls(
      job.input,
      { orgId: row.job.orgId, projectId: row.job.projectId },
      (key) => ctx.objects.getSignedUrl(key, ctx.config.SIGNED_URL_TTL_SEC),
    )
    const timeline = await loadTimelineOrSynthetic(ctx.db, row.job.id)
    return sendSuccess(
      reply,
      {
        ...job,
        input,
        userId: row.job.userId,
        userDisplayName: row.userDisplayName,
        userPhoneMasked: row.userPhoneMasked,
        userEmail: row.userEmail,
        orgId: row.job.orgId,
        projectId: row.job.projectId,
        providerKey: row.job.providerKey,
        providerRef: row.job.providerRef,
        timeline,
      },
      req.requestId,
    )
  })

  app.get(ApiPath.adminLedger, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as {
      page?: string
      pageSize?: string
      from?: string
      to?: string
      user?: string
      userId?: string
      flow?: string
      project?: string
      item?: string
    }
    const page = await ctx.wallet.listAdminLedger({
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      from: q.from,
      to: q.to,
      user: q.user,
      userId: q.userId,
      flow: q.flow,
      project: q.project,
      item: q.item,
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

  // --- Admin egress proxies ---

  app.get(ApiPath.adminProxies, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const items = await ctx.proxies.list()
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.post(ApiPath.adminProxies, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /admin/proxies'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as CreateProxyRequest
    const proxy = await ctx.proxies.create(body ?? ({} as CreateProxyRequest))
    const envelope = {
      ok: true as const,
      data: proxy,
      requestId: req.requestId,
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 201, envelope)
    return reply.status(201).send(envelope)
  })

  // Register before :proxyId so "probe" is not captured as an id.
  app.post(
    ApiPath.adminProxiesProbe,
    { bodyLimit: 2048 },
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const body = (req.body ?? {}) as ProbeProxyRequest
      const result = await ctx.proxies.probe(null, body.proxyUrl)
      return sendSuccess(reply, result, req.requestId)
    },
  )

  app.post(
    ApiPath.adminProxyProbe(':proxyId'),
    { bodyLimit: 2048 },
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const { proxyId } = req.params as { proxyId: string }
      const body = (req.body ?? {}) as ProbeProxyRequest
      const result = await ctx.proxies.probe(proxyId, body.proxyUrl)
      return sendSuccess(reply, result, req.requestId)
    },
  )

  app.patch(ApiPath.adminProxy(':proxyId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const { proxyId } = req.params as { proxyId: string }
    const route = `PATCH /admin/proxies/${proxyId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateProxyRequest
    const proxy = await ctx.proxies.update(proxyId, body ?? {})
    const envelope = {
      ok: true as const,
      data: proxy,
      requestId: req.requestId,
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.delete(ApiPath.adminProxy(':proxyId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const { proxyId } = req.params as { proxyId: string }
    const route = `DELETE /admin/proxies/${proxyId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    await ctx.proxies.remove(proxyId)
    const envelope = {
      ok: true as const,
      data: { id: proxyId },
      requestId: req.requestId,
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  // --- Admin channel modules (APIMart / 奇星 / DeepSeek) ---

  app.get(ApiPath.adminChannels, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const items = await ctx.channels.listChannels()
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.get(ApiPath.adminChannel(':channelId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const { channelId } = req.params as { channelId: string }
    const channel = await ctx.channels.getChannel(channelId)
    return sendSuccess(reply, channel, req.requestId)
  })

  app.patch(ApiPath.adminChannel(':channelId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const { channelId } = req.params as { channelId: string }
    const route = `PATCH /admin/channels/${channelId}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpdateChannelRequest
    const channel = await ctx.channels.updateChannel(channelId, body ?? {})
    const envelope = {
      ok: true as const,
      data: channel,
      requestId: req.requestId,
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.adminChannelModels(':channelId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const { channelId } = req.params as { channelId: string }
    const q = req.query as { modality?: string }
    const modality = q.modality as ModelModality | undefined
    const items = await ctx.channels.listModels(channelId, modality)
    return sendSuccess(reply, { items }, req.requestId)
  })

  app.patch(
    ApiPath.adminChannelModel(':channelId', ':modelId'),
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const idemKey = requireIdempotencyKey(req)
      const { channelId, modelId } = req.params as {
        channelId: string
        modelId: string
      }
      const route = `PATCH /admin/channels/${channelId}/models/${modelId}`
      const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
      if (cached) return reply.status(cached.status).send(cached.body)

      const body = req.body as UpdateChannelModelRequest
      const model = await ctx.channels.updateModel(channelId, modelId, body ?? {})
      const envelope = {
        ok: true as const,
        data: model,
        requestId: req.requestId,
      }
      await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
      return reply.status(200).send(envelope)
    },
  )

  app.put(
    ApiPath.adminChannelModelPrice(':channelId', ':modelId'),
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const idemKey = requireIdempotencyKey(req)
      const { channelId, modelId } = req.params as {
        channelId: string
        modelId: string
      }
      // Ensure model belongs to channel
      const models = await ctx.channels.listModels(channelId)
      if (!models.some((m) => m.id === modelId)) {
        throw AppError.notFound('模型不存在')
      }
      const route = `PUT /admin/channels/${channelId}/models/${modelId}/price`
      const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
      if (cached) return reply.status(cached.status).send(cached.body)

      const body = (req.body ?? {}) as UpsertModelPriceRequest
      const price = await ctx.pricing.upsertPrice(modelId, body)
      const envelope = {
        ok: true as const,
        data: price,
        requestId: req.requestId,
      }
      await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
      return reply.status(200).send(envelope)
    },
  )

  app.put(
    ApiPath.adminChannelModelCost(':channelId', ':modelId'),
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const idemKey = requireIdempotencyKey(req)
      const { channelId, modelId } = req.params as {
        channelId: string
        modelId: string
      }
      const models = await ctx.channels.listModels(channelId)
      if (!models.some((m) => m.id === modelId)) {
        throw AppError.notFound('模型不存在')
      }
      const route = `PUT /admin/channels/${channelId}/models/${modelId}/cost`
      const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
      if (cached) return reply.status(cached.status).send(cached.body)

      const body = (req.body ?? {}) as UpsertModelCostRequest
      const cost = await ctx.pricing.upsertCost(modelId, body)
      const envelope = {
        ok: true as const,
        data: cost,
        requestId: req.requestId,
      }
      await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
      return reply.status(200).send(envelope)
    },
  )

  app.get(ApiPath.adminProductPrices, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const q = req.query as { category?: string }
    if (
      q.category &&
      q.category !== VertexProductCategory.VertexImagine
    ) {
      throw AppError.validation('分类无效')
    }
    const rows = await ctx.productPricing.listByCategory(
      VertexProductCategory.VertexImagine,
    )
    return sendSuccess(reply, { items: rows }, req.requestId)
  })

  app.put(ApiPath.adminProductPrice(':code'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const { code } = req.params as { code: string }
    const route = `PUT /admin/product-prices/${code}`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = req.body as UpsertProductPriceRequest
    if (
      body?.tiers == null ||
      typeof body.tiers !== 'object' ||
      Array.isArray(body.tiers)
    ) {
      throw AppError.validation('请按分辨率填写积分')
    }
    const price = await ctx.productPricing.upsert(code, body)
    const envelope = {
      ok: true as const,
      data: price,
      requestId: req.requestId,
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(
    ApiPath.adminChannelHealth(':channelId'),
    {
      // Allow body-less POST from browsers / proxies without Content-Type.
      bodyLimit: 1024,
    },
    async (req, reply) => {
      const auth = await requireAuth(ctx, req)
      if (auth.role !== 'admin') throw AppError.forbidden()
      const { channelId } = req.params as { channelId: string }
      const result = await ctx.channels.health(channelId)
      return sendSuccess(reply, result, req.requestId)
    },
  )

  app.post(ApiPath.adminModelDebug(':modelId'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    if (auth.role !== 'admin') throw AppError.forbidden()
    const idemKey = requireIdempotencyKey(req)
    const { modelId } = req.params as { modelId: string }
    const route = `POST /admin/models/${modelId}/debug`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)

    const body = (req.body ?? {}) as AdminModelDebugRequest
    const result = await ctx.channels.debugModel(modelId, body)
    const envelope = {
      ok: true as const,
      data: result,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  await registerReplicateRoutes(app, ctx)
  await registerWalletRoutes(app, ctx)
  await registerReferralRoutes(app, ctx)
}

function sanitizeDownloadFilename(raw: string): string {
  const base = raw.replace(/[/\\?%*:|"<>]/g, '_').trim() || 'download.bin'
  return base.slice(0, 180)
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
