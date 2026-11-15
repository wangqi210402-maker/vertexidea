import { AppError } from '../../../http/errors.js'

/** Validate outbound proxy URL — host/port freely chosen; http(s) only. */
export function assertProxyUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw AppError.validation('请填写代理地址')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw AppError.validation('代理地址须为有效 URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.validation('代理地址须使用 http 或 https')
  }
  if (!parsed.hostname) {
    throw AppError.validation('代理地址须包含主机')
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
