import { AppError } from '../../../http/errors.js'

/** Validate outbound proxy URL — host/port freely chosen; http(s) only. */
export function assertProxyUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw AppError.validation('proxyUrl required')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw AppError.validation('proxyUrl must be a valid URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.validation('proxyUrl must use http or https')
  }
  if (!parsed.hostname) {
    throw AppError.validation('proxyUrl must include a host')
  }
  return trimmed
}

/** Mask userinfo in proxy URL for admin DTOs. */
export function maskProxyUrl(raw: string): string {
  try {
    const u = new URL(raw)
    if (u.username || u.password) {
      u.username = '***'
      u.password = ''
      return u.toString().replace(/\/$/, '') || `${u.protocol}//***@${u.host}`
    }
    return raw
  } catch {
    return '***'
  }
}
