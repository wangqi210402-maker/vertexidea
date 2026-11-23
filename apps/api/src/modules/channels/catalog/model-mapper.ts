import {
  costCardFromStored,
  presentChannelCost,
  presentChannelPrice,
  priceCardFromStored,
  type AdminChannel,
  type AdminChannelModel,
  type CatalogModel,
  type ChannelId,
  type ModelModality,
} from '@vertexidea/shared'
import type {
  ModelCost,
  ModelPrice,
  ProviderChannel,
  ProviderModel,
} from '@vertexidea/db'

export function toAdminChannel(
  row: ProviderChannel,
  proxyTitle: string | null = null,
  inboundProxyTitle: string | null = null,
): AdminChannel {
  const settings = (row.settingsJson as Record<string, unknown>) ?? {}
  const networkHint =
    typeof settings.networkHint === 'string' && settings.networkHint.trim()
      ? settings.networkHint.trim()
      : null
  return {
    id: row.id as ChannelId,
    title: row.title,
    enabled: row.enabled,
    baseUrl: row.baseUrl,
    secretConfigured: Boolean(row.secretCiphertext),
    settings,
    proxyId: row.proxyId ?? null,
    proxyTitle: row.proxyId ? proxyTitle : null,
    inboundProxyId: row.inboundProxyId ?? null,
    inboundProxyTitle: row.inboundProxyId ? inboundProxyTitle : null,
    requiresOverseasNetwork: settings.requiresOverseasNetwork === true,
    networkHint,
    updatedAt: row.updatedAt.toISOString(),
  }
}

function presentedPrice(model: ProviderModel, price: ModelPrice | null | undefined) {
  const capabilities = (model.capabilitiesJson as Record<string, unknown>) ?? {}
  return presentChannelPrice(
    model.modality as ModelModality,
    capabilities,
    priceCardFromStored(price?.points ?? 0, price?.tiersJson),
  )
}

export function toAdminChannelModel(
  model: ProviderModel,
  price: ModelPrice | null | undefined,
  cost: ModelCost | null | undefined,
): AdminChannelModel {
  const capabilities = (model.capabilitiesJson as Record<string, unknown>) ?? {}
  const presentedCost = presentChannelCost(
    model.modality as ModelModality,
    capabilities,
    cost ? costCardFromStored(cost.costFen, cost.tiersJson) : null,
  )
  return {
    id: model.id,
    channelId: model.channelId as ChannelId,
    modality: model.modality as AdminChannelModel['modality'],
    modelKey: model.modelKey,
    label: model.label,
    enabled: model.enabled,
    capabilities,
    sort: model.sort,
    ...presentedPrice(model, price),
    ...presentedCost,
  }
}

export function toCatalogModel(
  channel: ProviderChannel,
  model: ProviderModel,
  price: ModelPrice | null | undefined,
): CatalogModel {
  return {
    id: model.id,
    channelId: model.channelId as ChannelId,
    channelTitle: channel.title,
    modality: model.modality as CatalogModel['modality'],
    modelKey: model.modelKey,
    label: model.label,
    capabilities: (model.capabilitiesJson as Record<string, unknown>) ?? {},
    sort: model.sort,
    ...presentedPrice(model, price),
  }
}
