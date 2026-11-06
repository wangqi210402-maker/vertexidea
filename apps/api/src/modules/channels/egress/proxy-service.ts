import { asc, eq } from 'drizzle-orm'
import { egressProxies } from '@vertexidea/db'
import type {
  AdminProxy,
  CreateProxyRequest,
  ProxyProbeResult,
  UpdateProxyRequest,
} from '@vertexidea/shared'
import type { Db } from '../../../infra/pg.js'
import { AppError } from '../../../http/errors.js'
import { newId } from '../../../infra/ids.js'
import { toAdminProxy } from './proxy-mapper.js'
import { assertProxyUrl } from './proxy-url.js'
import { fetchViaProxy } from './proxy-fetch.js'

/** Lightweight HTTPS probe — confirms proxy can reach the public internet. */
const PROBE_URL = 'https://api.ipify.org?format=json'
const PROBE_TIMEOUT_MS = 12_000

export class ProxyService {
  constructor(private readonly db: Db) {}

  async list(): Promise<AdminProxy[]> {
    const rows = await this.db
      .select()
      .from(egressProxies)
      .orderBy(asc(egressProxies.title))
    return rows.map(toAdminProxy)
  }

  async get(id: string): Promise<AdminProxy> {
    const [row] = await this.db
      .select()
      .from(egressProxies)
      .where(eq(egressProxies.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('Proxy not found')
    return toAdminProxy(row)
  }

  async create(body: CreateProxyRequest): Promise<AdminProxy> {
    const title = body.title?.trim()
    if (!title) throw AppError.validation('title required')
    const proxyUrl = assertProxyUrl(body.proxyUrl)
    const id =
      body.id?.trim() ||
      newId('proxy').replace(/[^a-zA-Z0-9_.-]/g, '_')
    const now = new Date()

    const [existing] = await this.db
      .select()
      .from(egressProxies)
      .where(eq(egressProxies.id, id))
      .limit(1)
    if (existing) throw AppError.conflict('Proxy id already exists')

    await this.db.insert(egressProxies).values({
      id,
      title,
      proxyUrl,
      enabled: body.enabled ?? true,
      note: body.note ?? null,
      createdAt: now,
      updatedAt: now,
    })
    return this.get(id)
  }

  async update(id: string, patch: UpdateProxyRequest): Promise<AdminProxy> {
    const [row] = await this.db
      .select()
      .from(egressProxies)
      .where(eq(egressProxies.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('Proxy not found')

    const proxyUrl =
      patch.proxyUrl !== undefined
        ? assertProxyUrl(patch.proxyUrl)
        : row.proxyUrl

    await this.db
      .update(egressProxies)
      .set({
        title: patch.title?.trim() || row.title,
        proxyUrl,
        enabled: patch.enabled ?? row.enabled,
        note: patch.note !== undefined ? patch.note : row.note,
        updatedAt: new Date(),
      })
      .where(eq(egressProxies.id, id))

    return this.get(id)
  }

  async remove(id: string): Promise<void> {
    const [row] = await this.db
      .select()
      .from(egressProxies)
      .where(eq(egressProxies.id, id))
      .limit(1)
    if (!row) throw AppError.notFound('Proxy not found')
    await this.db.delete(egressProxies).where(eq(egressProxies.id, id))
  }

  /**
   * Resolve plaintext proxy URL for outbound fetch.
   * Missing / disabled → null (direct).
   */
  async resolveProxyUrl(
    proxyId: string | null | undefined,
  ): Promise<string | null> {
    if (!proxyId) return null
    const [row] = await this.db
      .select()
      .from(egressProxies)
      .where(eq(egressProxies.id, proxyId))
      .limit(1)
    if (!row || !row.enabled) return null
    return row.proxyUrl
  }

  /**
   * Probe connectivity via a proxy URL (enabled flag ignored).
   * Optional `overrideUrl` tests a draft before save.
   */
  async probe(
    proxyId: string | null,
    overrideUrl?: string | null,
  ): Promise<ProxyProbeResult> {
    let proxyUrl: string
    if (overrideUrl != null && overrideUrl.trim() !== '') {
      proxyUrl = assertProxyUrl(overrideUrl)
    } else if (proxyId) {
      const [row] = await this.db
        .select()
        .from(egressProxies)
        .where(eq(egressProxies.id, proxyId))
        .limit(1)
      if (!row) throw AppError.notFound('Proxy not found')
      proxyUrl = row.proxyUrl
    } else {
      throw AppError.validation('proxyUrl required')
    }

    return this.probeUrl(proxyUrl)
  }

  private async probeUrl(proxyUrl: string): Promise<ProxyProbeResult> {
    const checkedAt = new Date().toISOString()
    const started = Date.now()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS)
    try {
      const res = await fetchViaProxy(
        PROBE_URL,
        { method: 'GET', signal: ctrl.signal },
        proxyUrl,
      )
      const latencyMs = Date.now() - started
      if (!res.ok) {
        return {
          ok: false,
          detail: `探测目标返回 ${res.status}`,
          latencyMs,
          checkedAt,
        }
      }
      let egressIp: string | undefined
      try {
        const body = (await res.json()) as { ip?: string }
        if (typeof body.ip === 'string' && body.ip.trim()) {
          egressIp = body.ip.trim()
        }
      } catch {
        // ignore parse errors — status alone is enough
      }
      return {
        ok: true,
        detail: egressIp
          ? `代理可用 · 出口 IP ${egressIp}`
          : `代理可用 (${res.status})`,
        latencyMs,
        checkedAt,
      }
    } catch (err) {
      const latencyMs = Date.now() - started
      const msg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `超时（>${PROBE_TIMEOUT_MS}ms）· 检查端口/代理是否在监听`
            : err.message
          : 'network error'
      return { ok: false, detail: msg, latencyMs, checkedAt }
    } finally {
      clearTimeout(timer)
    }
  }
}
