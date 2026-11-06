import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type AdminProxy,
  type CreateProxyRequest,
  type ProxyProbeResult,
  type UpdateProxyRequest,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchAdminProxies(
  token: string,
): Promise<{ items: AdminProxy[] }> {
  return apiFetch<{ items: AdminProxy[] }>(ApiPath.adminProxies, {
    method: 'GET',
    token,
  })
}

export function createAdminProxy(
  token: string,
  body: CreateProxyRequest,
  idempotencyKey: string,
): Promise<AdminProxy> {
  return apiFetch<AdminProxy>(ApiPath.adminProxies, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function patchAdminProxy(
  token: string,
  proxyId: string,
  body: UpdateProxyRequest,
  idempotencyKey: string,
): Promise<AdminProxy> {
  return apiFetch<AdminProxy>(ApiPath.adminProxy(proxyId), {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function deleteAdminProxy(
  token: string,
  proxyId: string,
  idempotencyKey: string,
): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(ApiPath.adminProxy(proxyId), {
    method: 'DELETE',
    token,
    idempotencyKey,
  })
}

/** Probe saved profile; pass proxyUrl to test a draft override (e.g. :78988). */
export function postAdminProxyProbe(
  token: string,
  proxyId: string,
  proxyUrl?: string,
): Promise<ProxyProbeResult> {
  return apiFetch<ProxyProbeResult>(ApiPath.adminProxyProbe(proxyId), {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(proxyUrl ? { proxyUrl } : {}),
  })
}

/** Probe an unsaved URL from the create bar. */
export function postAdminProxiesProbe(
  token: string,
  proxyUrl: string,
): Promise<ProxyProbeResult> {
  return apiFetch<ProxyProbeResult>(ApiPath.adminProxiesProbe, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify({ proxyUrl }),
  })
}
