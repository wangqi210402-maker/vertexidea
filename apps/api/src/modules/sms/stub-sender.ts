import type { SmsSendInput, SmsSendResult, SmsSender } from './sender.js'

/** In-process sender for dev and tests. Does not call Aliyun. */
export class StubSmsSender implements SmsSender {
  readonly sent: SmsSendInput[] = []

  async sendVerification(input: SmsSendInput): Promise<SmsSendResult> {
    this.sent.push(input)
    return { bizId: 'stub' }
  }
}
