import { eq } from 'drizzle-orm'
import { egressProxies, providerChannels } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'

export const SEED_PROXY_LOCAL_HTTP = 'proxy_local_http'

export type SeedEgressResult = {
  /** True only when this call inserted the bootstrap row. */
  createdSeed: boolean
}

/**
 * Bootstrap helper for empty DBs only.
 *
 * Do **not** re-insert `proxy_local_http` after an admin deletes it — that
 * made 「本机代理」reappear on every API/worker restart (tsx watch included).
 * Port 7897 is illustrative; admins edit host/port freely in /admin/proxies.
 */
export async function seedEgressProxies(db: Db): Promise<SeedEgressResult> {
  const now = new Date()
  const anyRows = await db
    .select({ id: egressProxies.id })
    .from(egressProxies)
    .limit(1)

  if (anyRows.length === 0) {
    await db.insert(egressProxies).values({
      id: SEED_PROXY_LOCAL_HTTP,
      title: '本机代理',
      proxyUrl: 'http://127.0.0.1:7897',
      enabled: true,
      note: null,
      createdAt: now,
      updatedAt: now,
    })
    return { createdSeed: true }
  }

  const [have] = await db
    .select()
    .from(egressProxies)
    .where(eq(egressProxies.id, SEED_PROXY_LOCAL_HTTP))
    .limit(1)

  if (
    have &&
    (have.title.includes('示例') ||
      (have.note != null && have.note.includes('示例')))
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

  return { createdSeed: false }
}

/** Bind APIMart to the bootstrap proxy once, after channels exist. */
export async function bindApimartToSeedProxy(db: Db): Promise<void> {
  const [seedProxy] = await db
    .select({ id: egressProxies.id })
    .from(egressProxies)
    .where(eq(egressProxies.id, SEED_PROXY_LOCAL_HTTP))
    .limit(1)
  if (!seedProxy) return

  const [apimart] = await db
    .select()
    .from(providerChannels)
    .where(eq(providerChannels.id, 'apimart'))
    .limit(1)
  if (!apimart || apimart.proxyId != null) return

  await db
    .update(providerChannels)
    .set({ proxyId: SEED_PROXY_LOCAL_HTTP, updatedAt: new Date() })
    .where(eq(providerChannels.id, 'apimart'))
}
