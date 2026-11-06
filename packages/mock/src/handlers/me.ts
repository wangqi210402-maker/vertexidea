import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type BindPhoneRequest,
  type ChangePasswordRequest,
  type PointsLedgerEntry,
  type PointsLedgerKind,
  type UpdateMeRequest,
} from '@vertexidea/shared'
import { paginate } from '@vertexidea/shared/algo/server'
import {
  changeRuntimePassword,
  maskPhone,
} from '../auth/tokens.js'
import {
  getIdempotencyKey,
  requireAuth,
  requireWriteAuth,
} from '../http/auth-guard.js'
import { rememberIdempotent, replayIdempotent } from '../http/idempotent.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, notFound, validation } from '../http/response.js'
import { mockDb } from '../store/db.js'

const PATCH_ME = 'PATCH /me'
const POST_PASSWORD = 'POST /me/password'
const POST_PHONE = 'POST /me/phone'
const MOCK_SMS_CODE = '123456'

function parseLedgerKind(raw: string | null): PointsLedgerKind {
  if (raw === 'credit' || raw === 'debit') return raw
  return 'all'
}

function filterLedger(
  entries: PointsLedgerEntry[],
  kind: PointsLedgerKind,
  rangeDays: number,
): PointsLedgerEntry[] {
  let rows = entries
  if (kind === 'credit') rows = rows.filter((e) => e.delta > 0)
  else if (kind === 'debit') rows = rows.filter((e) => e.delta < 0)

  if (rangeDays > 0) {
    const cutoff = Date.now() - rangeDays * 24 * 60 * 60 * 1000
    rows = rows.filter((e) => Date.parse(e.createdAt) >= cutoff)
  }
  return rows
}

export const meHandlers = [
  http.get(mswPath(ApiPath.me), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const user = mockDb.getUser(auth.session.userId)
    if (!user) return notFound('用户不存在')
    return jsonSuccess(user)
  }),

  http.patch(mswPath(ApiPath.me), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, PATCH_ME, idemKey)
    if (replay) return replay

    let body: UpdateMeRequest
    try {
      body = (await request.json()) as UpdateMeRequest
    } catch {
      return validation('请求体无效')
    }

    const user = mockDb.getUser(auth.session.userId)
    if (!user) return notFound('用户不存在')

    if (body.displayName !== undefined) {
      const name = body.displayName.trim()
      if (!name || name.length > 32) {
        return validation('昵称长度需在 1–32 之间')
      }
    }

    const next = mockDb.updateUser(auth.session.userId, {
      displayName:
        body.displayName !== undefined
          ? body.displayName.trim()
          : user.displayName,
      avatarUrl:
        body.avatarUrl !== undefined ? body.avatarUrl : user.avatarUrl,
    })

    return rememberIdempotent(
      auth.session.userId,
      PATCH_ME,
      idemKey,
      jsonSuccess(next),
    )
  }),

  http.post(mswPath(ApiPath.mePassword), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, POST_PASSWORD, idemKey)
    if (replay) return replay

    let body: ChangePasswordRequest
    try {
      body = (await request.json()) as ChangePasswordRequest
    } catch {
      return validation('请求体无效')
    }

    const user = mockDb.getUser(auth.session.userId)
    if (!user) return notFound('用户不存在')

    if (!body.currentPassword || !body.newPassword) {
      return validation('请填写当前密码与新密码')
    }
    if (body.newPassword.length < 8) {
      return validation('新密码至少 8 位')
    }

    const ok = changeRuntimePassword(
      user.email,
      body.currentPassword,
      body.newPassword,
    )
    if (!ok) {
      return rememberIdempotent(
        auth.session.userId,
        POST_PASSWORD,
        idemKey,
        validation('当前密码不正确'),
      )
    }

    return rememberIdempotent(
      auth.session.userId,
      POST_PASSWORD,
      idemKey,
      jsonSuccess({ ok: true as const }),
    )
  }),

  http.post(mswPath(ApiPath.mePhone), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, POST_PHONE, idemKey)
    if (replay) return replay

    let body: BindPhoneRequest
    try {
      body = (await request.json()) as BindPhoneRequest
    } catch {
      return validation('请求体无效')
    }

    const digits = (body.phone ?? '').replace(/\D/g, '')
    if (digits.length !== 11) {
      return validation('请输入 11 位手机号')
    }
    if (body.code !== MOCK_SMS_CODE) {
      return validation('验证码错误（演示码 123456）')
    }

    const next = mockDb.updateUser(auth.session.userId, {
      phoneMasked: maskPhone(digits),
      phoneBound: true,
    })

    return rememberIdempotent(
      auth.session.userId,
      POST_PHONE,
      idemKey,
      jsonSuccess(next),
    )
  }),

  http.get(mswPath(ApiPath.mePointsLedger), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
      cursor: url.searchParams.get('cursor'),
    })
    const kind = parseLedgerKind(url.searchParams.get('kind'))
    const rangeRaw = Number(url.searchParams.get('rangeDays') ?? 0)
    const rangeDays = Number.isFinite(rangeRaw) && rangeRaw > 0 ? rangeRaw : 0

    const filtered = filterLedger(mockDb.ledger, kind, rangeDays)
    return jsonSuccess(paginate(filtered, { page, pageSize }))
  }),
]
