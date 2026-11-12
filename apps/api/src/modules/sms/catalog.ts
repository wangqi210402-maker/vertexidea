import type { SmsCodePurpose } from '@vertexidea/shared'

/** Production signature. Templates are bound to this short name. */
export const VERTEX_SMS_SIGN = '重庆顶点创想科技'

/** Temporary gifted signature from Aliyun SMS authentication. */
export const PNVS_SMS_SIGN = '恒创联众'

const VERTEX_TEMPLATES: Record<SmsCodePurpose, string> = {
  register: 'SMS_512518344',
  reset_password: 'SMS_512673298',
  change_current: 'SMS_512663363',
  change_new: 'SMS_512653389',
}

/** Gifted SMS-auth templates. They must be paired with PNVS_SMS_SIGN. */
const PNVS_TEMPLATES: Record<SmsCodePurpose, string> = {
  register: '100001',
  reset_password: '100003',
  change_current: '100005',
  change_new: '100004',
}

export function vertexSmsTemplate(purpose: SmsCodePurpose): string {
  return VERTEX_TEMPLATES[purpose]
}

export function pnvsSmsTemplate(purpose: SmsCodePurpose): string {
  return PNVS_TEMPLATES[purpose]
}

/** Minutes shown in the message. Matches the 10-minute code lifetime. */
export const SMS_CODE_MINUTES = '10'

export const SMS_CODE_VALID_SEC = 600
