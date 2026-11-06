import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type CreateProductRequest,
  type Product,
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

const CREATE_ROUTE = 'POST /products'

export const productHandlers = [
  http.get(mswPath(ApiPath.products), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = url.searchParams.get('q') ?? ''
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
      cursor: url.searchParams.get('cursor'),
    })

    const hits = searchRank(mockDb.productIndex, q, { limit: 500 })
    const items = hits.map((h) => h.entity.product)
    return jsonSuccess(paginate(items, { page, pageSize }))
  }),

  http.post(mswPath(ApiPath.products), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, CREATE_ROUTE, idemKey)
    if (replay) return replay

    let body: CreateProductRequest
    try {
      body = (await request.json()) as CreateProductRequest
    } catch {
      return validation('请求体无效')
    }

    if (!body.name?.trim()) {
      return validation('name 必填')
    }

    const now = new Date().toISOString()
    const product: Product = {
      id: mockDb.nextId('prd'),
      name: body.name.trim(),
      sku: body.sku ?? null,
      status: 'draft',
      coverAssetId: body.coverAssetId ?? null,
      coverUrl: null,
      tags: body.tags ?? [],
      createdAt: now,
      updatedAt: now,
    }
    mockDb.addProduct(product)

    return rememberIdempotent(
      auth.session.userId,
      CREATE_ROUTE,
      idemKey,
      jsonSuccess(product),
    )
  }),
]
