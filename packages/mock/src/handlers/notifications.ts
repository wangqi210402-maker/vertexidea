import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type MarkNotificationsReadRequest,
} from '@vertexidea/shared'
import { markNotificationsRead, paginate } from '@vertexidea/shared/algo/server'
import {
  getIdempotencyKey,
  requireAuth,
  requireWriteAuth,
} from '../http/auth-guard.js'
import { rememberIdempotent, replayIdempotent } from '../http/idempotent.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, notFound, validation } from '../http/response.js'
import { mockDb } from '../store/db.js'

const ROUTE = 'POST /notifications'

export const notificationHandlers = [
  http.get(mswPath(ApiPath.notifications), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    const ordered = [...mockDb.notifications].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )
    return jsonSuccess(paginate(ordered, { page, pageSize }))
  }),

  http.post(mswPath(ApiPath.notifications), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) {
      return validation('缺少 Idempotency-Key')
    }

    const replay = replayIdempotent(auth.session.userId, ROUTE, idemKey)
    if (replay) return replay

    let body: MarkNotificationsReadRequest
    try {
      body = (await request.json()) as MarkNotificationsReadRequest
    } catch {
      return validation('请求体无效')
    }

    if (!body.all && (!body.ids || body.ids.length === 0)) {
      return validation('请提供 ids 或 all=true')
    }

    const { notifications, result } = markNotificationsRead(
      mockDb.notifications,
      { ids: body.ids, all: body.all },
    )
    mockDb.setNotifications(notifications)

    return rememberIdempotent(
      auth.session.userId,
      ROUTE,
      idemKey,
      jsonSuccess(result),
    )
  }),

  http.post(mswPath(ApiPath.notificationsReadAll), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) {
      return validation('缺少 Idempotency-Key')
    }

    const route = 'POST /notifications/read-all'
    const replay = replayIdempotent(auth.session.userId, route, idemKey)
    if (replay) return replay

    const { notifications, result } = markNotificationsRead(
      mockDb.notifications,
      { all: true },
    )
    mockDb.setNotifications(notifications)

    return rememberIdempotent(
      auth.session.userId,
      route,
      idemKey,
      jsonSuccess(result),
    )
  }),

  http.post(mswPath(ApiPath.notificationRead(':id')), async ({ request, params }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const id = String(params.id ?? '')
    if (!id) return validation('缺少通知 id')

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) {
      return validation('缺少 Idempotency-Key')
    }

    const route = `POST /notifications/${id}/read`
    const replay = replayIdempotent(auth.session.userId, route, idemKey)
    if (replay) return replay

    const { notifications, result } = markNotificationsRead(
      mockDb.notifications,
      { ids: [id] },
    )
    mockDb.setNotifications(notifications)

    if (
      result.updatedIds.length === 0 &&
      !mockDb.notifications.some((n) => n.id === id)
    ) {
      return notFound('通知不存在')
    }

    return rememberIdempotent(
      auth.session.userId,
      route,
      idemKey,
      jsonSuccess(result),
    )
  }),
]
