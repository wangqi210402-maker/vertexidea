import { ProxyAgent, fetch as undiciFetch } from 'undici'

/**
 * Outbound fetch with optional HTTP(S) proxy.
 * Pure transport helper — no DB / catalog imports.
 */
export async function fetchViaProxy(
  url: string,
  init: RequestInit | undefined,
  proxyUrl: string | null | undefined,
): Promise<Response> {
  if (!proxyUrl) {
    return fetch(url, init)
  }
  const agent = new ProxyAgent(proxyUrl)
  try {
    // undici fetch + dispatcher; cast for DOM RequestInit vs undici types.
    return (await undiciFetch(url, {
      ...(init as Parameters<typeof undiciFetch>[1]),
      dispatcher: agent,
    })) as unknown as Response
  } finally {
    await agent.close().catch(() => undefined)
  }
}
