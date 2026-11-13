import { fetchViaProxy } from '../egress/proxy-fetch.js'

export type QixingHttpConfig = {
  baseUrl: string
  apiKey: string
  proxyUrl?: string | null
}

async function qixingFetch(
  cfg: QixingHttpConfig,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const base = cfg.baseUrl.replace(/\/$/, '')
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`
  return fetchViaProxy(
    url,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    },
    cfg.proxyUrl ?? null,
  )
}

export async function chatCompletions(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await qixingFetch(cfg, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`qixing chat ${res.status}`)
  return res.json()
}

export async function imageGenerations(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await qixingFetch(cfg, '/v1/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`qixing images ${res.status}`)
  return res.json()
}

export async function geminiGenerateContent(
  cfg: QixingHttpConfig,
  model: string,
  body: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
): Promise<unknown> {
  const res = await qixingFetch(
    cfg,
    `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { method: 'POST', body: JSON.stringify(body), signal: opts?.signal },
  )
  if (!res.ok) throw new Error(`qixing gemini ${res.status}`)
  return res.json()
}

export async function seedreamImages(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await qixingFetch(cfg, '/api/v3/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`qixing seedream ${res.status}`)
  return res.json()
}

export async function seedanceCreateTask(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await qixingFetch(cfg, '/api/v3/contents/generations/tasks', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`qixing seedance ${res.status}`)
  return res.json()
}

export async function klingMultiImage2Video(
  cfg: QixingHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await qixingFetch(cfg, '/kling/v1/videos/multi-image2video', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`qixing kling ${res.status}`)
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
