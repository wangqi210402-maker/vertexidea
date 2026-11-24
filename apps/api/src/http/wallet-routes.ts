import { Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import {
  ApiPath,
  VertexErrorCode,
  isRechargeOrderId,
  parsePayChannel,
  parseRechargeYuan,
  yuanStringToFen,
  type RechargeOrderListFilter,
} from '@vertexidea/shared'
import {
  rechargeAttemptIsOpen,
  replayedRechargeId,
} from '../modules/billing/recharge-replay.js'
import type { AppContext } from '../app-context.js'
import { AppError } from './errors.js'
import { requireAuth, requireIdempotencyKey } from './auth-hook.js'
import { sendSuccess } from './envelope.js'
import { verifyAlipayNotify } from '../modules/billing/pay/alipay.js'
import {
  decryptWechatResource,
  readPaidAmountFen,
  verifyWechatResponse,
} from '../modules/billing/pay/wechat.js'
import { asVerifyMaterial } from '../modules/billing/pay/pem.js'

const YUAN_MESSAGE = '充值金额须为 1 到 5000 的整数元'

export async function registerWalletRoutes(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => {
      try {
        const params = Object.fromEntries(new URLSearchParams(String(body)))
        done(null, params)
      } catch (err) {
        done(err as Error, undefined)
      }
    },
  )

  app.addHook('preParsing', async (req, _reply, payload) => {
    const url = req.url.split('?')[0] ?? ''
    if (url !== ApiPath.payWechatNotify) return payload
    const chunks: Buffer[] = []
    for await (const chunk of payload as AsyncIterable<Buffer | string>) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    }
    const raw = Buffer.concat(chunks)
    ;(req as { rawBody?: string }).rawBody = raw.toString('utf8')
    return Readable.from(raw)
  })

  app.get(ApiPath.wallet, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const home = await ctx.recharge.home(auth.orgId, auth.userId)
    return sendSuccess(reply, home, req.requestId)
  })

  app.get(ApiPath.walletRecharges, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const q = req.query as { page?: string; pageSize?: string; filter?: string }
    const filter = parseFilter(q.filter)
    const page = await ctx.recharge.list(auth.orgId, {
      page: q.page ? Number(q.page) : undefined,
      pageSize: q.pageSize ? Number(q.pageSize) : undefined,
      filter,
    })
    return sendSuccess(reply, page, req.requestId)
  })

  app.post(ApiPath.walletRecharges, async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const idemKey = requireIdempotencyKey(req)
    const route = 'POST /wallet/recharges'
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) {
      const replay = await replayCachedRecharge(ctx, auth.orgId, cached, req.requestId)
      if (replay) return reply.status(replay.status).send(replay.body)
    }

    const body = (req.body ?? {}) as { yuan?: unknown; channel?: unknown }
    const yuan = parseRechargeYuan(body.yuan)
    const channel = parsePayChannel(body.channel)
    if (yuan == null) throw AppError.validation(YUAN_MESSAGE)
    if (!channel) throw AppError.validation('请选择支付宝或微信支付')

    const order = await ctx.recharge.create({
      orgId: auth.orgId,
      userId: auth.userId,
      yuan,
      channel,
    })
    const envelope = {
      ok: true as const,
      data: order,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.get(ApiPath.walletRecharge(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const order = await ctx.recharge.get(auth.orgId, id)
    return sendSuccess(reply, order, req.requestId)
  })

  app.post(ApiPath.walletRechargeCancel(':id'), async (req, reply) => {
    const auth = await requireAuth(ctx, req)
    const { id } = req.params as { id: string }
    const idemKey = requireIdempotencyKey(req)
    const route = `POST /wallet/recharges/${id}/cancel`
    const cached = await ctx.idempotency.get(auth.userId, route, idemKey)
    if (cached) return reply.status(cached.status).send(cached.body)
    const order = await ctx.recharge.cancel(auth.orgId, id)
    const envelope = {
      ok: true as const,
      data: order,
      meta: { requestId: req.requestId },
    }
    await ctx.idempotency.set(auth.userId, route, idemKey, 200, envelope)
    return reply.status(200).send(envelope)
  })

  app.post(ApiPath.payAlipayNotify, async (req, reply) => {
    const params = (req.body ?? {}) as Record<string, string>
    const publicKey = (await ctx.paySettings.notifyMaterial()).alipayPublicKey
    const ok = publicKey
      ? await verifyAlipayNotify(params, publicKey)
      : false
    if (!ok) return reply.type('text/plain; charset=utf-8').send('failure')
    const orderId = params.out_trade_no ?? ''
    const status = params.trade_status ?? ''
    if (!isRechargeOrderId(orderId)) {
      return reply.type('text/plain; charset=utf-8').send('failure')
    }
    if (status === 'TRADE_SUCCESS' || status === 'TRADE_FINISHED') {
      const amountFen = yuanStringToFen(params.total_amount ?? '')
      if (amountFen == null) {
        return reply.type('text/plain; charset=utf-8').send('failure')
      }
      const result = await ctx.recharge.applyVerifiedPayment({
        orderId,
        amountFen,
        providerTradeNo: params.trade_no || null,
      })
      if (result === 'mismatch' || result === 'missing') {
        return reply.type('text/plain; charset=utf-8').send('failure')
      }
    }
    return reply.type('text/plain; charset=utf-8').send('success')
  })

  app.post(ApiPath.payWechatNotify, async (req, reply) => {
    const fail = () =>
      reply.status(500).send({ code: 'FAIL', message: '失败' })
    const ack = () => reply.status(200).send({ code: 'SUCCESS', message: '成功' })
    const raw = (req as { rawBody?: string }).rawBody ?? ''
    const notify = await ctx.paySettings.notifyMaterial()
    const platformCert = asVerifyMaterial(notify.wechatPlatformCert)
    const platformSerial = notify.wechatPlatformSerial.trim()
    const apiV3Key = notify.wechatApiV3Key.trim()
    if (!raw || !platformCert || !platformSerial || !apiV3Key) return fail()
    const verified = verifyWechatResponse(
      (name) => readHeader(req.headers[name]),
      raw,
      {
        platformSerial,
        platformCert,
      },
    )
    if (!verified) return fail()
    let payload: {
      event_type?: string
      resource?: { ciphertext?: string; nonce?: string; associated_data?: string }
    }
    try {
      payload = JSON.parse(raw) as typeof payload
    } catch {
      return fail()
    }
    if (payload.event_type && payload.event_type !== 'TRANSACTION.SUCCESS') {
      return ack()
    }
    let plain: {
      out_trade_no?: string
      trade_state?: string
      transaction_id?: string
      amount?: { total?: number; currency?: string }
    }
    try {
      plain = JSON.parse(
        decryptWechatResource(apiV3Key, payload.resource ?? {}),
      ) as typeof plain
    } catch (err) {
      console.error(
        '[pay] wechat notify',
        err instanceof Error ? err.message : err,
      )
      return fail()
    }
    const orderId = plain.out_trade_no ?? ''
    if (!isRechargeOrderId(orderId)) return fail()
    if (plain.trade_state !== 'SUCCESS') return ack()
    const amountFen = readPaidAmountFen(plain.amount)
    if (amountFen == null) return fail()
    const result = await ctx.recharge.applyVerifiedPayment({
      orderId,
      amountFen,
      providerTradeNo: plain.transaction_id || null,
    })
    if (result === 'mismatch' || result === 'missing') return fail()
    return ack()
  })
}

async function replayCachedRecharge(
  ctx: AppContext,
  orgId: string,
  cached: { status: number; body: unknown },
  requestId: string,
): Promise<{ status: number; body: unknown } | null> {
  if (cached.status !== 200) return cached
  const orderId = replayedRechargeId(cached.body)
  if (!orderId) return cached
  try {
    const current = await ctx.recharge.get(orgId, orderId)
    if (!rechargeAttemptIsOpen(current.status)) return null
    return {
      status: 200,
      body: {
        ok: true,
        data: current,
        meta: { requestId },
      },
    }
  } catch (err) {
    if (err instanceof AppError && err.code === VertexErrorCode.NOT_FOUND) return null
    throw err
  }
}

function parseFilter(value: string | undefined): RechargeOrderListFilter {
  if (value === 'open' || value === 'paid') return value
  return 'all'
}

function readHeader(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}
