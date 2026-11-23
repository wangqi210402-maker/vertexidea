import { claimUpstreamSubmit } from '../../../infra/upstream-claim.js'
import type { OutboundClient } from '../egress/outbound.js'
import { upstreamErrorDetail } from '../upstream-error.js'

export type QixingHttpConfig = {
  baseUrl: string
  apiKey: string
  outbound: OutboundClient
}

async function qixingFetch(
  cfg: QixingHttpConfig,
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

async function qixingHttpError(res: Response, what: string): Promise<Error> {
  let detail: string | null = null
  try {
    detail = upstreamErrorDetail(await res.text())
  } catch {
    detail = null
  }
  return new Error(detail ?? `qixing ${what} ${res.status}`)
}

export async function chatCompletions(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/v1/chat/completions', body })
  const res = await qixingFetch(cfg, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await qixingHttpError(res, 'chat')
  return res.json()
}

export async function imageGenerations(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/v1/images/generations', body })
  const res = await qixingFetch(cfg, '/v1/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await qixingHttpError(res, 'images')
  return res.json()
}

export async function geminiGenerateContent(
  cfg: QixingHttpConfig,
  model: string,
  body: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
): Promise<unknown> {
  await claimUpstreamSubmit({
    path: `/v1beta/models/${model}:generateContent`,
    body,
  })
  const res = await qixingFetch(
    cfg,
    `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { method: 'POST', body: JSON.stringify(body), signal: opts?.signal },
  )
  if (!res.ok) throw await qixingHttpError(res, 'gemini')
  return res.json()
}

export async function seedreamImages(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/api/v3/images/generations', body })
  const res = await qixingFetch(cfg, '/api/v3/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await qixingHttpError(res, 'seedream')
  return res.json()
}

export async function seedanceCreateTask(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/api/v3/contents/generations/tasks', body })
  const res = await qixingFetch(cfg, '/api/v3/contents/generations/tasks', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await qixingHttpError(res, 'seedance')
  return res.json()
}

export async function klingMultiImage2Video(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  await claimUpstreamSubmit({ path: '/kling/v1/videos/multi-image2video', body })
  const res = await qixingFetch(cfg, '/kling/v1/videos/multi-image2video', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await qixingHttpError(res, 'kling')
  return res.json()
}

export async function probe(
  cfg: QixingHttpConfig,
): Promise<{ ok: boolean; detail?: string }> {
  try {
    const res = await qixingFetch(cfg, '/v1/models', { method: 'GET' })
    if (res.ok || res.status === 404 || res.status === 405) {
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
