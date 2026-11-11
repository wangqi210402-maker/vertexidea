/** Vendor port. Identity code never imports an Aliyun type. */
export type SmsSendInput = {
  /** Domestic 11-digit number, no country code. */
  phoneNational: string
  code: string
}

export type SmsSendResult = {
  bizId: string
}

export interface SmsSender {
  sendVerification(input: SmsSendInput): Promise<SmsSendResult>
}
