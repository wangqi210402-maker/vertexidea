import { fetch as undiciFetch } from 'undici'
import {
  closeSharedProxyAgents,
  getSharedProxyAgent,
} from './proxy-agent-pool.js'

export { closeSharedProxyAgents, getSharedProxyAgent }

/**
 * Outbound fetch with optional HTTP(S) proxy.
 * Pure transport helper — no DB / catalog imports.
 *
 * When `proxyUrl` is set, uses a process-shared ProxyAgent for that URL.
 * Agents must stay open for the lifetime of any returned Response body —
 * do not close-per-request (see proxy-agent-pool.ts).
 */
export async function fetchViaProxy(
  url: string,
  init: RequestInit | undefined,
  proxyUrl: string | null | undefined,
): Promise<Response> {
  if (!proxyUrl) {
    return fetch(url, init)
  }
  const agent = getSharedProxyAgent(proxyUrl)
  // undici fetch + dispatcher; cast for DOM RequestInit vs undici types.
  return (await undiciFetch(url, {
    ...(init as Parameters<typeof undiciFetch>[1]),
    dispatcher: agent,
  })) as unknown as Response
}

/** Map opaque undici transport failures to actionable messages. */
export function mapProxyBodyError(err: unknown, context: string): Error {
  if (err instanceof TypeError && /terminated/i.test(err.message)) {
    return new Error(
      `${context}：代理连接在响应体读取完成前被关闭（terminated）`,
    )
  }
  if (err instanceof Error) return err
  return new Error(`${context}：${String(err)}`)
}
