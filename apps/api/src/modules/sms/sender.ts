import type { SmsCodePurpose, SmsDeliverMode } from '@vertexidea/shared'

/** Vendor port. Identity code never imports an Aliyun type. */
export type SmsSendInput = {
  /** Domestic 11-digit number, no country code. */
  phoneNational: string
  purpose: SmsCodePurpose
  /**
   * Present when this process generated the code.
   * Absent for SMS authentication, which generates the code itself.
   */
  code?: string
}

export type SmsSendResult = {
  bizId: string
}

export type SmsCheckInput = {
  phoneNational: string
  purpose: SmsCodePurpose
  code: string
}

export interface SmsGateway {
  sendVerification(input: SmsSendInput): Promise<SmsSendResult>
  /** Set only when the vendor, not Redis, decides whether the code matches. */
  checkVerification?(input: SmsCheckInput): Promise<boolean>
}

export type SmsGateways = Record<SmsDeliverMode, SmsGateway>
