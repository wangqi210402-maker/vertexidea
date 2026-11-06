/** Admin-facing egress proxy profile — password in URL is masked. */
export type AdminProxy = {
  id: string
  title: string
  /** Full URL when no userinfo; otherwise scheme://***@host:port */
  proxyUrlMasked: string
  enabled: boolean
  note: string | null
  updatedAt: string
}

export type CreateProxyRequest = {
  id?: string
  title: string
  /** Full proxy URL — host/port freely set (e.g. http://127.0.0.1:7897). */
  proxyUrl: string
  enabled?: boolean
  note?: string | null
}

export type UpdateProxyRequest = {
  title?: string
  /** Omit to keep existing URL. */
  proxyUrl?: string
  enabled?: boolean
  note?: string | null
}

/** Admin probe of an egress proxy (does not require enabled). */
export type ProxyProbeResult = {
  ok: boolean
  detail?: string
  /** Round-trip ms for the probe request. */
  latencyMs?: number
  checkedAt: string
}

/** Probe a not-yet-saved URL (create bar / draft override). */
export type ProbeProxyRequest = {
  proxyUrl: string
}
