import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type AdminOverview,
  type AdminTemplateRow,
  type AdminUserRow,
  type Me,
  type ModerateTemplateRequest,
} from '@vertexidea/shared'
import { paginate, searchRank } from '@vertexidea/shared/algo/server'
import {
  getIdempotencyKey,
  requireAdmin,
} from '../http/auth-guard.js'
import { rememberIdempotent, replayIdempotent } from '../http/idempotent.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, notFound, validation } from '../http/response.js'
import { mockDb } from '../store/db.js'

const MODERATE_ROUTE = 'POST /admin/templates/:id/moderate'

function toAdminUser(user: Me): AdminUserRow {
  return {
    ...user,
    status: user.id === 'user_readonly' ? 'suspended' : 'active',
  }
}

export const adminHandlers = [
  http.get(mswPath(ApiPath.adminOverview), ({ request }) => {
    const auth = requireAdmin(request)
    if (!auth.ok) return auth.response

    const overview: AdminOverview = {
      userCount: Object.keys(mockDb.users).length,
      activeJobCount: mockDb.jobs.filter((j) =>
        ['queued', 'running', 'partial'].includes(j.status),
      ).length,
      pendingTemplateCount: mockDb.adminTemplates.filter(
        (t) => t.moderation === 'pending',
      ).length,
      ledgerEntryCount: mockDb.ledger.length,
    }
    return jsonSuccess(overview)
  }),

  http.get(mswPath(ApiPath.adminUsers), ({ request }) => {
    const auth = requireAdmin(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    let rows: AdminUserRow[] = Object.values(mockDb.users).map((u) =>
      toAdminUser(u),
    )
    if (q) {
      rows = rows.filter(
        (u) =>
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q),
      )
    }
    return jsonSuccess(paginate(rows, { page, pageSize }))
  }),

  http.get(mswPath(ApiPath.adminJobs), ({ request }) => {
    const auth = requireAdmin(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = url.searchParams.get('q') ?? ''
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    const hits = searchRank(mockDb.jobIndex, q, { limit: 500 })
    const items = hits.map((h) => h.entity.job)
    return jsonSuccess(paginate(items, { page, pageSize }))
  }),

  http.get(mswPath(ApiPath.adminLedger), ({ request }) => {
    const auth = requireAdmin(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    return jsonSuccess(paginate(mockDb.ledger, { page, pageSize }))
  }),

  http.get(mswPath(ApiPath.adminTemplates), ({ request }) => {
    const auth = requireAdmin(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    return jsonSuccess(paginate(mockDb.adminTemplates, { page, pageSize }))
  }),

  http.post(
    mswPath(ApiPath.adminTemplateModerate(':id')),
    async ({ request, params }) => {
      const auth = requireAdmin(request)
      if (!auth.ok) return auth.response
      if (auth.session.writeForbidden) {
        return validation('无写权限')
      }

      const idemKey = getIdempotencyKey(request)
      if (!idemKey) return validation('缺少 Idempotency-Key')

      const id = String(params.id ?? '')
      const route = `${MODERATE_ROUTE}:${id}`
      const replay = replayIdempotent(auth.session.userId, route, idemKey)
      if (replay) return replay

      let body: ModerateTemplateRequest
      try {
        body = (await request.json()) as ModerateTemplateRequest
      } catch {
        return validation('请求体无效')
      }

      if (body.action !== 'approve' && body.action !== 'reject') {
        return validation('action 无效')
      }

      const idx = mockDb.adminTemplates.findIndex((t) => t.id === id)
      if (idx < 0) return notFound('模板不存在')

      const current = mockDb.adminTemplates[idx]!
      const next: AdminTemplateRow = {
        ...current,
        moderation: body.action === 'approve' ? 'approved' : 'rejected',
        updatedAt: new Date().toISOString(),
      }
      mockDb.adminTemplates[idx] = next

      return rememberIdempotent(
        auth.session.userId,
        route,
        idemKey,
        jsonSuccess(next),
      )
    },
  ),
]
