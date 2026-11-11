import type { SmsCodePurpose } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { OtpStore } from './otp-store.js'
import type { SmsSender } from './sender.js'
import { toNational } from './phone.js'

/**
 * Purpose policy sits above the OTP store and the vendor.
 * Register / reset hide whether the number exists. Change-phone always sends.
 */
export class SmsCodeService {
  constructor(
    private readonly otp: OtpStore,
    private readonly sender: SmsSender,
  ) {}

  async issue(input: {
    phoneE164: string
    purpose: SmsCodePurpose
    ip: string
    accountExists: boolean
    suspended?: boolean
  }): Promise<void> {
    await this.otp.reserve(input.phoneE164, input.ip)
    if (this.suppress(input)) return

    const code = await this.otp.put(input.purpose, input.phoneE164)
    try {
      await this.sender.sendVerification({
        phoneNational: toNational(input.phoneE164),
        code,
      })
    } catch (err) {
      await this.otp.drop(input.purpose, input.phoneE164)
      if (err instanceof AppError) throw err
      throw AppError.internal('短信服务暂不可用')
    }
  }

  async consume(
    phoneE164: string,
    purpose: SmsCodePurpose,
    code: string,
  ): Promise<boolean> {
    return this.otp.consume(purpose, phoneE164, code)
  }

  private suppress(input: {
    purpose: SmsCodePurpose
    accountExists: boolean
    suspended?: boolean
  }): boolean {
    if (input.purpose === 'register') return input.accountExists
    if (input.purpose === 'reset_password') {
      return !input.accountExists || input.suspended === true
    }
    return false
  }
}
