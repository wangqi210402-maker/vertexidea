import { http } from 'msw'
import {
  ApiPath,
  normalizePageQuery,
  type Asset,
  type AssetSort,
  type CreateAssetRequest,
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

const CREATE_ROUTE = 'POST /assets'
const MAX_ASSET_BYTES = 50 * 1024 * 1024
const SORTS = new Set<AssetSort>(['new', 'old', 'big', 'small'])

function parseSort(raw: string | null): AssetSort {
  if (raw && SORTS.has(raw as AssetSort)) return raw as AssetSort
  return 'new'
}

function sortAssets(items: Asset[], sort: AssetSort): Asset[] {
  const next = [...items]
  switch (sort) {
    case 'old':
      return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    case 'big':
      return next.sort((a, b) => b.sizeBytes - a.sizeBytes)
    case 'small':
      return next.sort((a, b) => a.sizeBytes - b.sizeBytes)
    case 'new':
    default:
      return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}

export const assetHandlers = [
  http.get(mswPath(ApiPath.assets), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = url.searchParams.get('q') ?? ''
    const kind = url.searchParams.get('kind') ?? ''
    const sort = parseSort(url.searchParams.get('sort'))
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    const hits = searchRank(mockDb.assetIndex, q, { limit: 500 })
    let items = hits.map((h) => h.entity.asset)
    if (kind) items = items.filter((a) => a.kind === kind)
    items = sortAssets(items, sort)
    return jsonSuccess(paginate(items, { page, pageSize }))
  }),

  http.post(mswPath(ApiPath.assets), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, CREATE_ROUTE, idemKey)
    if (replay) return replay

    let body: CreateAssetRequest
    try {
      body = (await request.json()) as CreateAssetRequest
    } catch {
      return validation('请求体无效')
    }

    if (
      !body.name?.trim() ||
      !body.kind ||
      !body.mimeType ||
      !body.url ||
      typeof body.sizeBytes !== 'number'
    ) {
      return validation('name、kind、mimeType、sizeBytes、url 必填')
    }

    if (body.sizeBytes < 0 || body.sizeBytes > MAX_ASSET_BYTES) {
      return validation('文件大小超出限制', {
        maxBytes: MAX_ASSET_BYTES,
        sizeBytes: body.sizeBytes,
      })
    }

    const now = new Date().toISOString()
    const asset: Asset = {
      id: mockDb.nextId('ast'),
      name: body.name.trim(),
      kind: body.kind,
      mimeType: body.mimeType,
      sizeBytes: Math.floor(body.sizeBytes),
      url: body.url,
      sku: body.sku?.trim() || null,
      width: body.width ?? null,
      height: body.height ?? null,
      durationMs: body.durationMs ?? null,
      tags: body.tags ?? [],
      createdAt: now,
      updatedAt: now,
    }
    mockDb.addAsset(asset)

    return rememberIdempotent(
      auth.session.userId,
      CREATE_ROUTE,
      idemKey,
      jsonSuccess(asset),
    )
  }),
]
