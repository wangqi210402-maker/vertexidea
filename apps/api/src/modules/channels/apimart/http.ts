import { fetchViaProxy } from '../egress/proxy-fetch.js'

export type ApimartHttpConfig = {
  baseUrl: string
  apiKey: string
  proxyUrl?: string | null
}

async function apimartFetch(
  cfg: ApimartHttpConfig,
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

/** OpenAI-style chat — Shore-aligned path. */
export async function chatCompletions(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await apimartFetch(cfg, '/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`apimart chat ${res.status}`)
  }
  return res.json()
}

/** Image generations — Shore-aligned path. */
export async function imageGenerations(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await apimartFetch(cfg, '/v1/images/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`apimart images ${res.status}`)
  }
  return res.json()
}

/** Video generations (Wan) — Shore-aligned path. */
export async function videoGenerations(
  cfg: ApimartHttpConfig,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await apimartFetch(cfg, '/v1/videos/generations', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`apimart videos ${res.status}`)
  }
  return res.json()
}

export async function getTask(
  cfg: ApimartHttpConfig,
  taskId: string,
): Promise<unknown> {
  const res = await apimartFetch(
    cfg,
    `/v1/tasks/${encodeURIComponent(taskId)}?language=zh`,
  )
  if (!res.ok) {
    throw new Error(`apimart task ${res.status}`)
  }
  return res.json()
}

export async function probe(
  cfg: ApimartHttpConfig,
): Promise<{ ok: boolean; detail?: string }> {
  try {
    const res = await apimartFetch(cfg, '/v1/models', { method: 'GET' })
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
