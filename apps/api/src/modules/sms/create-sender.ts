import type { AppConfig } from '../../config/env.js'
import { createAliyunSdkSend, createAliyunSmsSender } from './aliyun-sender.js'
import type { SmsSender } from './sender.js'
import { StubSmsSender } from './stub-sender.js'

export async function createSmsSender(config: AppConfig): Promise<SmsSender> {
  if (config.SMS_DELIVER !== 'aliyun') return new StubSmsSender()
  const send = await createAliyunSdkSend({
    accessKeyId: config.ALIBABA_CLOUD_ACCESS_KEY_ID ?? '',
    accessKeySecret: config.ALIBABA_CLOUD_ACCESS_KEY_SECRET ?? '',
    regionId: config.ALIBABA_CLOUD_REGION_ID,
  })
  return createAliyunSmsSender({
    signName: config.ALIYUN_SMS_SIGN_NAME ?? '',
    templateCode: config.ALIYUN_SMS_TEMPLATE_CODE ?? '',
    send,
  })
}
