import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type CreateTemplateRequest,
  type Template,
} from '@vertexidea/shared'
import { paginate, searchRank } from '@vertexidea/shared/algo/server'
import {
  getIdempotencyKey,
  requireAuth,
  requireWriteAuth,
} from '../http/auth-guard.js'
import { rememberIdempotent, replayIdempotent } from '../http/idempotent.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, validation } from '../http/response.js'
import { mockDb } from '../store/db.js'

const CREATE_ROUTE = 'POST /templates'

export const templateHandlers = [
  http.get(mswPath(ApiPath.templates), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = url.searchParams.get('q') ?? ''
    const kind = url.searchParams.get('kind') ?? ''
    const tag = url.searchParams.get('tag') ?? ''
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    const hits = searchRank(mockDb.templateIndex, q, { limit: 500 })
    let items = hits.map((h) => h.entity.template)
    if (kind) items = items.filter((t) => t.kind === kind)
    if (tag) items = items.filter((t) => t.tags.includes(tag))
    return jsonSuccess(paginate(items, { page, pageSize }))
  }),

  http.post(mswPath(ApiPath.templates), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, CREATE_ROUTE, idemKey)
    if (replay) return replay

    let body: CreateTemplateRequest
    try {
      body = (await request.json()) as CreateTemplateRequest
    } catch {
      return validation('请求体无效')
    }

    if (!body.title?.trim() || !body.kind || !body.moduleId) {
      return validation('title、kind、moduleId 必填')
    }

    const now = new Date().toISOString()
    const template: Template = {
      id: mockDb.nextId('tpl'),
      title: body.title.trim(),
      kind: body.kind,
      moduleId: body.moduleId,
      featureId: body.featureId ?? null,
      thumbUrl: body.thumbUrl ?? null,
      tags: body.tags ?? [],
      createdAt: now,
      updatedAt: now,
    }
    mockDb.addTemplate(template)

    return rememberIdempotent(
      auth.session.userId,
      CREATE_ROUTE,
      idemKey,
      jsonSuccess(template),
    )
  }),
]
