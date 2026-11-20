import { getSessionToken } from './auth/session'

/** Local 复刻台 web. 顶点创想固定 5173，复刻台让开到 5174。 */
const REPLICA_ORIGIN = (
  import.meta.env.VITE_REPLICA_APP_URL ?? 'http://127.0.0.1:5174'
).replace(/\/$/, '')

export function replicaOrigin(): string {
  return REPLICA_ORIGIN
}

export function openReplicaApp(): void {
  const token = getSessionToken()
  if (!token) return
  window.location.assign(
    `${REPLICA_ORIGIN}/projects#access_token=${encodeURIComponent(token)}`,
  )
}
