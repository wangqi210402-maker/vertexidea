import type { AppConfig } from '../../config/env.js'
import { AppError } from '../../http/errors.js'
import { createAliyunSdkSend, createAliyunSmsSender } from './aliyun-sender.js'
import { PNVS_SMS_SIGN, VERTEX_SMS_SIGN, vertexSmsTemplate } from './catalog.js'
import { createPnvsRpc, createPnvsSmsGateway } from './pnvs-sender.js'
import type { SmsGateways } from './sender.js'
import { StubSmsSender } from './stub-sender.js'

function requireKeys(config: AppConfig): {
  accessKeyId: string
  accessKeySecret: string
  regionId: string
} {
  const accessKeyId = config.ALIBABA_CLOUD_ACCESS_KEY_ID?.trim() ?? ''
  const accessKeySecret = config.ALIBABA_CLOUD_ACCESS_KEY_SECRET?.trim() ?? ''
  if (!accessKeyId || !accessKeySecret) {
    throw AppError.internal('短信服务暂不可用')
  }
  return {
    accessKeyId,
    accessKeySecret,
    regionId: config.ALIBABA_CLOUD_REGION_ID,
  }
}

/** Both vendors are wired. The admin row chooses which one runs. */
export function createSmsGateways(config: AppConfig): SmsGateways {
  let dysms: ReturnType<typeof createAliyunSdkSend> | null = null
  return {
    stub: new StubSmsSender(),
    aliyun: createAliyunSmsSender({
      signName: VERTEX_SMS_SIGN,
      templateCode: vertexSmsTemplate,
      send: async (body) => {
        dysms ??= createAliyunSdkSend(requireKeys(config))
        return (await dysms)(body)
      },
    }),
    pnvs: createPnvsSmsGateway({
      signName: PNVS_SMS_SIGN,
      call: (action, query) => createPnvsRpc(requireKeys(config))(action, query),
    }),
  }
}
