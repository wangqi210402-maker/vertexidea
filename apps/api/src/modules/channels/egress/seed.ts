import { eq } from 'drizzle-orm'
import { egressProxies, providerChannels } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'

export const SEED_PROXY_LOCAL_HTTP = 'proxy_local_http'

/** Example local HTTP proxy — port is illustrative only; edit in admin. */
export async function seedEgressProxies(db: Db): Promise<void> {
  const now = new Date()
  const [have] = await db
    .select()
    .from(egressProxies)
    .where(eq(egressProxies.id, SEED_PROXY_LOCAL_HTTP))
    .limit(1)

  if (!have) {
    await db.insert(egressProxies).values({
      id: SEED_PROXY_LOCAL_HTTP,
      title: '本机代理',
      proxyUrl: 'http://127.0.0.1:7897',
      enabled: true,
      note: null,
      createdAt: now,
      updatedAt: now,
    })
  } else if (
    have.title.includes('示例') ||
    (have.note != null && have.note.includes('示例'))
  ) {
    // Soft-clean old seed copy without touching custom titles/URLs.
    await db
      .update(egressProxies)
      .set({
        title: '本机代理',
        note: null,
        updatedAt: now,
      })
      .where(eq(egressProxies.id, SEED_PROXY_LOCAL_HTTP))
  }

  // Bind APIMart to example proxy when still unbound (overseas egress).
  const [apimart] = await db
    .select()
    .from(providerChannels)
    .where(eq(providerChannels.id, 'apimart'))
    .limit(1)
  if (apimart && apimart.proxyId == null) {
    await db
      .update(providerChannels)
      .set({ proxyId: SEED_PROXY_LOCAL_HTTP, updatedAt: now })
      .where(eq(providerChannels.id, 'apimart'))
  }
}
