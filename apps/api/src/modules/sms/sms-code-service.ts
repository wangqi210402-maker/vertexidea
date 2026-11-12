import type { SmsCodePurpose, SmsDeliverMode } from '@vertexidea/shared'
import { VertexErrorCode } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { OtpStore } from './otp-store.js'
import type { SmsGateways, SmsSendInput } from './sender.js'
import { toNational } from './phone.js'

/**
 * Purpose policy sits above the OTP store and the vendor.
 * Register / reset hide whether the number exists. Change-phone always sends.
 * The admin row chooses the vendor on every send and every check.
 */
export class SmsCodeService {
  constructor(
    private readonly otp: OtpStore,
    private readonly modeOf: () => Promise<SmsDeliverMode>,
    private readonly gateways: SmsGateways,
  ) {}

  async issue(input: {
    phoneE164: string
    purpose: SmsCodePurpose
    ip: string
    accountExists: boolean
    suspended?: boolean
  }): Promise<void> {
    const mode = await this.modeOf()
    await this.otp.reserve(input.phoneE164, input.ip)
    if (this.suppress(input)) return

    const gateway = this.gateways[mode]
    const sendInput: SmsSendInput = {
      phoneNational: toNational(input.phoneE164),
      purpose: input.purpose,
    }
    if (mode !== 'pnvs') {
      sendInput.code = await this.otp.put(input.purpose, input.phoneE164)
    }
    try {
      await gateway.sendVerification(sendInput)
    } catch (err) {
      if (!(err instanceof AppError) || err.code !== VertexErrorCode.RATE_LIMIT) {
        await this.otp.drop(input.purpose, input.phoneE164)
      }
      if (err instanceof AppError) throw err
      throw AppError.internal('短信服务暂不可用')
    }
  }

  async consume(
    phoneE164: string,
    purpose: SmsCodePurpose,
    code: string,
  ): Promise<boolean> {
    const mode = await this.modeOf()
    if (mode === 'pnvs') {
      const check = this.gateways.pnvs.checkVerification
      if (!check) throw AppError.internal('短信服务暂不可用')
      return check({
        phoneNational: toNational(phoneE164),
        purpose,
        code,
      })
    }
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
