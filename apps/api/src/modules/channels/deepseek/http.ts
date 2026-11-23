import { claimUpstreamSubmit } from '../../../infra/upstream-claim.js'
import type { OutboundClient } from '../egress/outbound.js'
import { upstreamErrorDetail } from '../upstream-error.js'

export type DeepseekHttpConfig = {
  baseUrl: string
  apiKey: string
  outbound: OutboundClient
}

async function deepseekFetch(
  cfg: DeepseekHttpConfig,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const base = cfg.baseUrl.replace(/\/$/, '')
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`
  return cfg.outbound.fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
}

export async function chatCompletions(
  cfg: DeepseekHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/v1/chat/completions', body })
  const res = await deepseekFetch(cfg, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail: string | null = null
    try {
      detail = upstreamErrorDetail(await res.text())
    } catch {
      detail = null
    }
    throw new Error(detail ?? `deepseek chat ${res.status}`)
  }
  return res.json()
}

export async function probe(
  cfg: DeepseekHttpConfig,
): Promise<{ ok: boolean; detail?: string }> {
  try {
    const res = await deepseekFetch(cfg, '/models', { method: 'GET' })
    if (res.ok || res.status === 404) {
      return { ok: true, detail: `reachable (${res.status})` }
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, detail: `auth failed (${res.status})` }
    }
    return { ok: false, detail: `status ${res.status}` }
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'network error',
    }
  }
}
