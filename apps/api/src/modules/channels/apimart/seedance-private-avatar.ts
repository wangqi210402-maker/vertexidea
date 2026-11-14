/**
 * APIMart Seedance private-avatar (虚拟人像素材) — model-library only.
 * Docs: https://docs.apimart.ai/cn/api-reference/videos/seedance-2-0/private-avatar
 */
import { and, eq } from 'drizzle-orm'
import { libraryModelSlots } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'
import type { ObjectStorePort } from '../../../infra/object-store.js'
import type { ChannelService } from '../catalog/channel-service.js'
import { clampTimeoutMs, extractTaskId } from '../debug-shared.js'
import { awaitApimartTaskResult, type ApimartHttpConfig } from './http.js'
import { fetchViaProxy, mapProxyBodyError } from '../egress/proxy-fetch.js'

export type SeedanceAvatarEnsureDeps = {
  db: Db
  objects: ObjectStorePort
  channels: ChannelService
  orgId: string
  projectId: string
  slotId: string
  /** Optional signed URL TTL for source image GET. */
  signedTtlSec?: number
}

type UsableAsset = {
  assetId: string
  assetUrl: string
  status: string
}

async function resolveApimartCfg(
  channels: ChannelService,
): Promise<ApimartHttpConfig> {
  const rt = await channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart 通道未启用或缺少密钥，无法登记 Seedance 人像')
  }
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function postPrivateAvatar(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const base = cfg.baseUrl.replace(/\/$/, '')
  const url = `${base}/v1/seedance2/private-avatar`
  let res: Response
  try {
    res = await fetchViaProxy(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      cfg.proxyUrl ?? null,
    )
  } catch (err) {
    throw mapProxyBodyError(err, 'Seedance 人像入库')
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(
      `Seedance 人像入库失败 HTTP ${res.status}${text ? ` · ${text.slice(0, 200)}` : ''}`,
    )
  }
  return res.json()
}

function pickUsableAsset(payload: unknown): UsableAsset | null {
  if (!payload || typeof payload !== 'object') return null
  const data = (payload as { data?: unknown }).data
  const root =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : (payload as Record<string, unknown>)
  const result =
    root.result && typeof root.result === 'object'
      ? (root.result as Record<string, unknown>)
      : root

  const list =
    (Array.isArray(result.usable_assets) && result.usable_assets) ||
    (Array.isArray(result.assets) && result.assets) ||
    []

  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const assetUrl =
      typeof row.asset_url === 'string' ? row.asset_url.trim() : ''
    const assetId =
      typeof row.asset_id === 'string' ? row.asset_id.trim() : ''
    const status =
      typeof row.status === 'string' ? row.status.trim() : 'Active'
    if (assetUrl.startsWith('asset://') && status.toLowerCase() === 'active') {
      return { assetId: assetId || assetUrl.slice('asset://'.length), assetUrl, status: 'Active' }
    }
  }

  // Single-asset shorthand
  const singleUrl =
    typeof result.asset_url === 'string' ? result.asset_url.trim() : ''
  if (singleUrl.startsWith('asset://')) {
    const assetId =
      typeof result.asset_id === 'string'
        ? result.asset_id.trim()
        : singleUrl.slice('asset://'.length)
    return { assetId, assetUrl: singleUrl, status: 'Active' }
  }
  return null
}

async function markSlotFailed(
  db: Db,
  slotId: string,
  orgId: string,
  projectId: string,
): Promise<void> {
  await db
    .update(libraryModelSlots)
    .set({
      seedanceAssetStatus: 'Failed',
      seedanceSyncedAt: new Date(),
    })
    .where(
      and(
        eq(libraryModelSlots.id, slotId),
        eq(libraryModelSlots.orgId, orgId),
        eq(libraryModelSlots.projectId, projectId),
      ),
    )
}

/**
 * Reuse Active `asset://` on the model slot, or POST private-avatar + poll + write back.
 * Only for library_model_slots — never call for shoe / apparel / scene / video.
 */
export async function ensureSeedanceAvatar(
  deps: SeedanceAvatarEnsureDeps,
): Promise<string> {
  const { db, objects, channels, orgId, projectId, slotId } = deps
  const [slot] = await db
    .select()
    .from(libraryModelSlots)
    .where(
      and(
        eq(libraryModelSlots.id, slotId),
        eq(libraryModelSlots.orgId, orgId),
        eq(libraryModelSlots.projectId, projectId),
      ),
    )
    .limit(1)
  if (!slot) {
    throw new Error('模特图不存在，无法登记 Seedance 人像')
  }

  const existingUrl = slot.seedanceAssetUrl?.trim() ?? ''
  const existingStatus = (slot.seedanceAssetStatus ?? '').trim()
  if (
    existingUrl.startsWith('asset://') &&
    existingStatus.toLowerCase() === 'active'
  ) {
    return existingUrl
  }

  const imageUrl = await objects.getSignedUrl(
    slot.objectKey,
    deps.signedTtlSec,
  )
  if (!imageUrl?.trim()) {
    throw new Error('模特图无法生成公网地址，人像入库失败')
  }

  await db
    .update(libraryModelSlots)
    .set({
      seedanceAssetStatus: 'processing',
      seedanceSyncedAt: new Date(),
    })
    .where(eq(libraryModelSlots.id, slotId))

  const cfg = await resolveApimartCfg(channels)
  const name = `library-model-${slot.modelId}-${slot.role}`.slice(0, 64)
  let created: unknown
  try {
    created = await postPrivateAvatar(cfg, {
      asset_type: 'Image',
      model: 'seedance-2.5',
      url: imageUrl,
      name,
      project_name: 'vertexidea-library',
    })
  } catch (err) {
    await markSlotFailed(db, slotId, orgId, projectId)
    throw err
  }

  // Some submit acks already embed usable assets.
  const early = pickUsableAsset(created)
  if (early) {
    await db
      .update(libraryModelSlots)
      .set({
        seedanceAssetId: early.assetId,
        seedanceAssetUrl: early.assetUrl,
        seedanceAssetStatus: 'Active',
        seedanceSyncedAt: new Date(),
      })
      .where(eq(libraryModelSlots.id, slotId))
    return early.assetUrl
  }

  const taskId = extractTaskId(created)
  if (!taskId) {
    await markSlotFailed(db, slotId, orgId, projectId)
    throw new Error('Seedance 人像入库未返回任务 ID')
  }

  let payload: unknown
  try {
    ;({ payload } = await awaitApimartTaskResult({
      cfg,
      created,
      timeoutMs: clampTimeoutMs(undefined, 'image'),
    }))
  } catch (err) {
    await markSlotFailed(db, slotId, orgId, projectId)
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`模特人像认证失败：${msg}`)
  }

  const usable = pickUsableAsset(payload)
  if (!usable) {
    await markSlotFailed(db, slotId, orgId, projectId)
    throw new Error(
      '模特人像认证未通过或未返回可用 asset://（请更换清晰正脸图后重试）',
    )
  }

  await db
    .update(libraryModelSlots)
    .set({
      seedanceAssetId: usable.assetId,
      seedanceAssetUrl: usable.assetUrl,
      seedanceAssetStatus: 'Active',
      seedanceSyncedAt: new Date(),
    })
    .where(eq(libraryModelSlots.id, slotId))

  return usable.assetUrl
}

/** After putModelSlots — ensure each prepared identity (or sole) slot. */
export async function ensureSeedanceAvatarsForModelSlots(deps: {
  db: Db
  objects: ObjectStorePort
  channels: ChannelService
  orgId: string
  projectId: string
  slotIds: string[]
  signedTtlSec?: number
}): Promise<void> {
  for (const slotId of deps.slotIds) {
    await ensureSeedanceAvatar({
      db: deps.db,
      objects: deps.objects,
      channels: deps.channels,
      orgId: deps.orgId,
      projectId: deps.projectId,
      slotId,
      signedTtlSec: deps.signedTtlSec,
    })
  }
}
