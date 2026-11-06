import type { AdminProxy } from '@vertexidea/shared'
import type { EgressProxy } from '@vertexidea/db'
import { maskProxyUrl } from './proxy-url.js'

export function toAdminProxy(row: EgressProxy): AdminProxy {
  return {
    id: row.id,
    title: row.title,
    proxyUrlMasked: maskProxyUrl(row.proxyUrl),
    enabled: row.enabled,
    note: row.note ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}
