import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminChannel,
  type AdminChannelModel,
  type AdminModelDebugRequest,
  type AdminModelDebugResult,
  type ChannelHealthResult,
  type ChannelId,
  type ModelModality,
  type UpdateChannelModelRequest,
  type UpdateChannelRequest,
  type UpsertModelCostRequest,
  type UpsertModelPriceRequest,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminChannels(
  token: string,
): Promise<{ items: AdminChannel[] }> {
  return apiFetch<{ items: AdminChannel[] }>(ApiPath.adminChannels, {
    method: 'GET',
    token,
  })
}

export function fetchAdminChannel(
  token: string,
  channelId: ChannelId,
): Promise<AdminChannel> {
  return apiFetch<AdminChannel>(ApiPath.adminChannel(channelId), {
    method: 'GET',
    token,
  })
}

export function patchAdminChannel(
  token: string,
  channelId: ChannelId,
  body: UpdateChannelRequest,
  idempotencyKey: string,
): Promise<AdminChannel> {
  return apiFetch<AdminChannel>(ApiPath.adminChannel(channelId), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchAdminChannelModels(
  token: string,
  channelId: ChannelId,
  modality?: ModelModality,
): Promise<{ items: AdminChannelModel[] }> {
  const qs = modality ? `?modality=${encodeURIComponent(modality)}` : ''
  return apiFetch<{ items: AdminChannelModel[] }>(
    `${ApiPath.adminChannelModels(channelId)}${qs}`,
    { method: 'GET', token },
  )
}

export function patchAdminChannelModel(
  token: string,
  channelId: ChannelId,
  modelId: string,
  body: UpdateChannelModelRequest,
  idempotencyKey: string,
): Promise<AdminChannelModel> {
  return apiFetch<AdminChannelModel>(
    ApiPath.adminChannelModel(channelId, modelId),
    {
      method: 'PATCH',
      token,
      idempotencyKey,
      headers: { 'Content-Type': CONTENT_TYPE_JSON },
      body: JSON.stringify(body),
    },
  )
}

export function putAdminChannelModelPrice(
  token: string,
  channelId: ChannelId,
  modelId: string,
  body: UpsertModelPriceRequest,
  idempotencyKey: string,
): Promise<{
  modelId: string
  points: number
  billUnit: string
  tiers: Record<string, number> | null
}> {
  return apiFetch(ApiPath.adminChannelModelPrice(channelId, modelId), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function putAdminChannelModelCost(
  token: string,
  channelId: ChannelId,
  modelId: string,
  body: UpsertModelCostRequest,
  idempotencyKey: string,
): Promise<{
  modelId: string
  points: number
  billUnit: string
  tiers: Record<string, number> | null
}> {
  return apiFetch(ApiPath.adminChannelModelCost(channelId, modelId), {
    method: 'PUT',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function postAdminChannelHealth(
  token: string,
  channelId: ChannelId,
): Promise<ChannelHealthResult> {
  return apiFetch<ChannelHealthResult>(ApiPath.adminChannelHealth(channelId), {
    method: 'POST',
    token,
    // Empty JSON body so Fastify accepts application/json (no 415).
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: '{}',
  })
}

export function postAdminModelDebug(
  token: string,
  modelId: string,
  body: AdminModelDebugRequest,
  idempotencyKey: string,
): Promise<AdminModelDebugResult> {
  return apiFetch<AdminModelDebugResult>(ApiPath.adminModelDebug(modelId), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
