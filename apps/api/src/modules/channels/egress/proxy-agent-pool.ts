import { ProxyAgent } from 'undici'

/**
 * Process-lifetime ProxyAgent pool keyed by proxy URL.
 *
 * undici tears down in-flight response body streams when `ProxyAgent.close()`
 * runs — callers then see `TypeError: terminated` on `arrayBuffer()` / `json()`.
 * Never close an agent while any Response from it may still be consumed.
 */
const agents = new Map<string, ProxyAgent>()

export function getSharedProxyAgent(proxyUrl: string): ProxyAgent {
  let agent = agents.get(proxyUrl)
  if (!agent) {
    agent = new ProxyAgent(proxyUrl)
    agents.set(proxyUrl, agent)
  }
  return agent
}

/** Close every pooled agent. Call only on process shutdown (or in tests). */
export async function closeSharedProxyAgents(): Promise<void> {
  const closing = [...agents.entries()].map(async ([url, agent]) => {
    agents.delete(url)
    await agent.close().catch(() => undefined)
  })
  await Promise.all(closing)
}
