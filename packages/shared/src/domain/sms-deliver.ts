/** Which SMS vendor serves verification codes. The admin console is the switch. */
export const SMS_DELIVER_MODES = ['aliyun', 'pnvs', 'stub'] as const

export type SmsDeliverMode = (typeof SMS_DELIVER_MODES)[number]

export function isSmsDeliverMode(value: string): value is SmsDeliverMode {
  return (SMS_DELIVER_MODES as readonly string[]).includes(value)
}

/** Admin SMS switch. No secrets. */
export type AdminSmsSettings = {
  mode: SmsDeliverMode
}

export type UpdateAdminSmsSettings = {
  mode: SmsDeliverMode
}
