import { cnMobileNational, normalizeCnMobile } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'

/** Mainland mobile as E.164, or a validation error. */
export function requireCnMobile(input: string): string {
  const phone = normalizeCnMobile(input ?? '')
  if (!phone) throw AppError.validation('手机号格式不正确')
  return phone
}

export function toNational(e164: string): string {
  return cnMobileNational(e164)
}
