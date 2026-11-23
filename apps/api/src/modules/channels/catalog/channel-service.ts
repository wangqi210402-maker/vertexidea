import { and, asc, eq } from 'drizzle-orm'
import {
  modelCosts,
  modelPrices,
  providerChannels,
  providerModels,
} from '@vertexidea/db'
import type {
  AdminChannel,
  AdminChannelModel,
  AdminModelDebugRequest,
  AdminModelDebugResult,
  CatalogModel,
  ChannelId,
  ChannelHealthResult,
  ModelModality,
  UpdateChannelModelRequest,
  UpdateChannelRequest,
} from '@vertexidea/shared'
import type { Db } from '../../../infra/pg.js'
import { AppError } from '../../../http/errors.js'
import { CHANNEL_IDS, type ChannelRuntime } from '../types.js'
import {
  decryptSecret,
  encryptSecret,
} from '../secrets/secret-box.js'
import {
  toAdminChannel,
  toAdminChannelModel,
  toCatalogModel,
} from './model-mapper.js'
import type { ProviderPort } from '../../providers/port.js'
import {
  createInboundClient,
  createOutboundClient,
} from '../egress/index.js'
import type { ProxyService } from '../egress/proxy-service.js'
import { apimartDebugCall } from '../apimart/debug.js'
import { deepseekDebugCall } from '../deepseek/debug.js'
import { qixingDebugCall } from '../qixing/debug.js'
import { normalizeDebugBody } from '../debug-shared.js'

export type JobRouteInput = {
  modelId?: string
  modelKey?: string
  channelId?: string
  providerKey?: string
}

export type ResolvedJobRoute = {
  channelId: ChannelId
  modelId: string
  modelKey: string
}

/** Model row for channel adapter execute (server-side caps authority). */
export type ExecuteModelRef = ResolvedJobRoute & {
  modality: ModelModality
  capabilities: Record<string, unknown>
}

function assertChannelId(id: string): ChannelId {
  if (!(CHANNEL_IDS as readonly string[]).includes(id)) {
    throw AppError.validation('未知渠道')
  }
  return id as ChannelId
}

export class ChannelService {
  constructor(
    private readonly db: Db,
    private readonly masterSecret: string,
    private readonly adapters: Map<string, ProviderPort>,
    private readonly proxies: ProxyService,
  ) {}

  private async boundProxyId(
    proxyId: string | null,
  ): Promise<string | null> {
    if (proxyId === null || proxyId === '') return null
    await this.proxies.get(proxyId)
    return proxyId
  }

  private async proxyTitleOf(
    proxyId: string | null | undefined,
  ): Promise<string | null> {
    if (!proxyId) return null
    try {
      const p = await this.proxies.get(proxyId)
      return p.title
    } catch {
      return null
    }
  }

  async getChannel(channelId: string): Promise<AdminChannel> {
    const id = assertChannelId(channelId)
    const [row] = await this.db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('渠道不存在')
    return toAdminChannel(
      row,
      await this.proxyTitleOf(row.proxyId),
      await this.proxyTitleOf(row.inboundProxyId),
    )
  }

  async listChannels(): Promise<AdminChannel[]> {
    const rows = await this.db.select().from(providerChannels)
    const byId = new Map(rows.map((r) => [r.id, r]))
    const out: AdminChannel[] = []
    for (const id of CHANNEL_IDS) {
      const row = byId.get(id)
      if (!row) {
        out.push({
          id,
          title: id,
          enabled: false,
          baseUrl: '',
          secretConfigured: false,
          settings: {},
          proxyId: null,
          proxyTitle: null,
          inboundProxyId: null,
          inboundProxyTitle: null,
          requiresOverseasNetwork: false,
          networkHint: null,
          updatedAt: new Date(0).toISOString(),
        })
        continue
      }
      out.push(
        toAdminChannel(
          row,
          await this.proxyTitleOf(row.proxyId),
          await this.proxyTitleOf(row.inboundProxyId),
        ),
      )
    }
    return out
  }

  async updateChannel(
    channelId: string,
    patch: UpdateChannelRequest,
  ): Promise<AdminChannel> {
    const id = assertChannelId(channelId)
    const [row] = await this.db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('渠道不存在')

    const now = new Date()
    let secretCiphertext = row.secretCiphertext
    if (patch.secret !== undefined) {
      secretCiphertext =
        patch.secret.trim() === ''
          ? null
          : encryptSecret(patch.secret.trim(), this.masterSecret)
    }

    let proxyId = row.proxyId ?? null
    if (patch.proxyId !== undefined) {
      proxyId = await this.boundProxyId(patch.proxyId)
    }
    let inboundProxyId = row.inboundProxyId ?? null
    if (patch.inboundProxyId !== undefined) {
      inboundProxyId = await this.boundProxyId(patch.inboundProxyId)
    }

    await this.db
      .update(providerChannels)
      .set({
        title: patch.title ?? row.title,
        enabled: patch.enabled ?? row.enabled,
        baseUrl: patch.baseUrl?.trim() || row.baseUrl,
        secretCiphertext,
        proxyId,
        inboundProxyId,
        settingsJson: patch.settings ?? row.settingsJson ?? {},
        updatedAt: now,
      })
      .where(eq(providerChannels.id, id))

    return this.getChannel(id)
  }

  async listModels(
    channelId: string,
    modality?: ModelModality,
  ): Promise<AdminChannelModel[]> {
    const id = assertChannelId(channelId)
    const rows = await this.db
      .select({
        model: providerModels,
        price: modelPrices,
        cost: modelCosts,
      })
      .from(providerModels)
      .leftJoin(modelPrices, eq(modelPrices.modelId, providerModels.id))
      .leftJoin(modelCosts, eq(modelCosts.modelId, providerModels.id))
      .where(
        modality
          ? and(
              eq(providerModels.channelId, id),
              eq(providerModels.modality, modality),
            )
          : eq(providerModels.channelId, id),
      )
      .orderBy(asc(providerModels.sort), asc(providerModels.label))

    return rows.map((r) => toAdminChannelModel(r.model, r.price, r.cost))
  }

  async updateModel(
    channelId: string,
    modelId: string,
    patch: UpdateChannelModelRequest,
  ): Promise<AdminChannelModel> {
    const id = assertChannelId(channelId)
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(
        and(eq(providerModels.id, modelId), eq(providerModels.channelId, id)),
      )
      .limit(1)
    if (!model) throw AppError.notFound('模型不存在')

    await this.db
      .update(providerModels)
      .set({
        label: patch.label ?? model.label,
        enabled: patch.enabled ?? model.enabled,
        sort: patch.sort ?? model.sort,
        capabilitiesJson: patch.capabilities ?? model.capabilitiesJson ?? {},
        updatedAt: new Date(),
      })
      .where(eq(providerModels.id, modelId))

    const [price] = await this.db
      .select()
      .from(modelPrices)
      .where(eq(modelPrices.modelId, modelId))
      .limit(1)
    const [cost] = await this.db
      .select()
      .from(modelCosts)
      .where(eq(modelCosts.modelId, modelId))
      .limit(1)
    const [updated] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, modelId))
      .limit(1)
    return toAdminChannelModel(updated!, price, cost)
  }

  async resolveRuntime(channelId: string): Promise<ChannelRuntime | null> {
    const id = assertChannelId(channelId)
    const [row] = await this.db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, id))
      .limit(1)
    if (!row) return null
    const [outboundUrl, inboundUrl] = await Promise.all([
      this.proxies.resolveProxyUrl(row.proxyId),
      this.proxies.resolveProxyUrl(row.inboundProxyId),
    ])
    return {
      enabled: row.enabled,
      baseUrl: row.baseUrl,
      apiKey: decryptSecret(row.secretCiphertext, this.masterSecret),
      outbound: createOutboundClient(outboundUrl),
      inbound: createInboundClient(inboundUrl),
    }
  }

  async health(channelId: string): Promise<ChannelHealthResult> {
    const id = assertChannelId(channelId)
    const runtime = await this.resolveRuntime(id)
    const checkedAt = new Date().toISOString()
    if (!runtime) {
      return { ok: false, detail: 'Channel not seeded', checkedAt }
    }
    if (!runtime.enabled) {
      return { ok: false, detail: 'Channel disabled', checkedAt }
    }
    if (!runtime.apiKey) {
      return { ok: false, detail: 'API key not configured', checkedAt }
    }
    const adapter = this.adapters.get(id)
    if (!adapter) {
      return { ok: false, detail: 'Adapter missing', checkedAt }
    }
    try {
      const result = await adapter.health()
      return { ok: result.ok, detail: result.detail, checkedAt }
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : 'health failed',
        checkedAt,
      }
    }
  }

  /**
   * Admin-only real minimal upstream call. Does not enqueue jobs or debit wallet.
   */
  async debugModel(
    modelId: string,
    body: AdminModelDebugRequest = {},
  ): Promise<AdminModelDebugResult> {
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, modelId))
      .limit(1)
    if (!model) throw AppError.notFound('模型不存在')

    const channelId = assertChannelId(model.channelId)
    await this.assertRoutable({ channelId, modelId: model.id })

    const runtime = await this.resolveRuntime(channelId)
    if (!runtime?.enabled || !runtime.apiKey) {
      throw AppError.validation('渠道未启用或未配置密钥')
    }

    const modality = model.modality as ModelModality
    const capabilities =
      (model.capabilitiesJson as Record<string, unknown>) ?? {}
    const normalized = normalizeDebugBody(modality, body)
    const input = {
      modelKey: model.modelKey,
      modality,
      capabilities,
      ...normalized,
    }

    if (channelId === 'apimart') return apimartDebugCall(runtime, input)
    if (channelId === 'qixing') return qixingDebugCall(runtime, input)
    if (channelId === 'deepseek') return deepseekDebugCall(runtime, input)
    throw AppError.validation('未知渠道')
  }

  /**
   * Product catalog — only routable models
   * (channel enabled ∧ secret configured ∧ model enabled).
   */
  async listAvailableModels(
    modality?: ModelModality,
  ): Promise<CatalogModel[]> {
    const rows = await this.db
      .select({
        channel: providerChannels,
        model: providerModels,
        price: modelPrices,
      })
      .from(providerModels)
      .innerJoin(
        providerChannels,
        eq(providerChannels.id, providerModels.channelId),
      )
      .leftJoin(modelPrices, eq(modelPrices.modelId, providerModels.id))
      .where(
        modality
          ? and(
              eq(providerChannels.enabled, true),
              eq(providerModels.enabled, true),
              eq(providerModels.modality, modality),
            )
          : and(
              eq(providerChannels.enabled, true),
              eq(providerModels.enabled, true),
            ),
      )
      .orderBy(
        asc(providerChannels.id),
        asc(providerModels.sort),
        asc(providerModels.label),
      )

    return rows
      .filter((r) => Boolean(r.channel.secretCiphertext))
      .map((r) => toCatalogModel(r.channel, r.model, r.price))
  }

  /** True when channel+model may appear in product UX and execute. */
  async isRoutable(opts: {
    channelId: string
    modelId?: string
    modelKey?: string
  }): Promise<boolean> {
    try {
      await this.assertRoutable(opts)
      return true
    } catch {
      return false
    }
  }

  /**
   * Routable model + modality/capabilities for worker execute.
   * Caps are read server-side — clients may not invent wire modes.
   */
  async resolveExecuteModel(opts: {
    channelId: string
    modelId?: string
    modelKey?: string
  }): Promise<ExecuteModelRef> {
    const route = await this.assertRoutable(opts)
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, route.modelId))
      .limit(1)
    if (!model) {
      throw AppError.validation('模型不存在', { modelId: route.modelId })
    }
    return {
      ...route,
      modality: model.modality as ModelModality,
      capabilities:
        (model.capabilitiesJson as Record<string, unknown>) ?? {},
    }
  }

  async assertRoutable(opts: {
    channelId: string
    modelId?: string
    modelKey?: string
  }): Promise<ResolvedJobRoute> {
    const channelId = assertChannelId(opts.channelId)
    const [channel] = await this.db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, channelId))
      .limit(1)
    if (!channel) {
      throw AppError.validation('渠道不存在', { channelId })
    }
    if (!channel.enabled) {
      throw AppError.validation('渠道未启用，无法使用该模型', { channelId })
    }
    if (!channel.secretCiphertext) {
      throw AppError.validation('渠道未配置密钥，无法使用该模型', {
        channelId,
      })
    }

    let model =
      opts.modelId != null
        ? (
            await this.db
              .select()
              .from(providerModels)
              .where(
                and(
                  eq(providerModels.id, opts.modelId),
                  eq(providerModels.channelId, channelId),
                ),
              )
              .limit(1)
          )[0]
        : undefined

    if (!model && opts.modelKey) {
      model = (
        await this.db
          .select()
          .from(providerModels)
          .where(
            and(
              eq(providerModels.channelId, channelId),
              eq(providerModels.modelKey, opts.modelKey),
            ),
          )
          .limit(1)
      )[0]
    }

    if (!model) {
      throw AppError.validation('模型不存在或不属于该渠道', {
        channelId,
        modelId: opts.modelId,
        modelKey: opts.modelKey,
      })
    }
    if (!model.enabled) {
      throw AppError.validation('模型已禁用', {
        channelId,
        modelId: model.id,
      })
    }

    return {
      channelId,
      modelId: model.id,
      modelKey: model.modelKey,
    }
  }

  /** Channel enabled + secret present (no model row). */
  async assertChannelLive(channelId: string): Promise<ChannelId> {
    const id = assertChannelId(channelId)
    const [channel] = await this.db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, id))
      .limit(1)
    if (!channel) {
      throw AppError.validation('渠道不存在', { channelId: id })
    }
    if (!channel.enabled) {
      throw AppError.validation('渠道未启用，无法使用', { channelId: id })
    }
    if (!channel.secretCiphertext) {
      throw AppError.validation('渠道未配置密钥，无法使用', { channelId: id })
    }
    return id
  }

  /**
   * Resolve + assert routability from job input.
   * Returns null when input has no channel/model (legacy Stub path).
   */
  async assertJobRoute(
    input: JobRouteInput | null | undefined,
  ): Promise<ResolvedJobRoute | null> {
    const modelId =
      typeof input?.modelId === 'string' ? input.modelId : undefined
    const modelKey =
      typeof input?.modelKey === 'string' ? input.modelKey : undefined
    const channelIdRaw =
      typeof input?.channelId === 'string'
        ? input.channelId
        : typeof input?.providerKey === 'string'
          ? input.providerKey
          : undefined

    if (!modelId && !channelIdRaw && !modelKey) return null

    if (modelId && !channelIdRaw) {
      const [model] = await this.db
        .select()
        .from(providerModels)
        .where(eq(providerModels.id, modelId))
        .limit(1)
      if (!model) {
        throw AppError.validation('模型不存在', { modelId })
      }
      return this.assertRoutable({
        channelId: model.channelId,
        modelId: model.id,
      })
    }

    if (!channelIdRaw) {
      throw AppError.validation('缺少 channelId / providerKey')
    }

    if (!modelId && !modelKey) {
      const channelId = await this.assertChannelLive(channelIdRaw)
      return { channelId, modelId: '', modelKey: '' }
    }

    return this.assertRoutable({
      channelId: channelIdRaw,
      modelId,
      modelKey,
    })
  }
}
