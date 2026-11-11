import DysmsClient, { SendSmsRequest } from '@alicloud/dysmsapi20170525'
import { $OpenApiUtil } from '@alicloud/openapi-core'
import { RuntimeOptions } from '@darabonba/typescript'
import { AppError } from '../../http/errors.js'
import type { SmsSendInput, SmsSendResult, SmsSender } from './sender.js'

export type AliyunSendSmsBody = {
  phoneNumbers: string
  signName: string
  templateCode: string
  templateParam: string
}

export type AliyunSendSmsResult = {
  code?: string
  message?: string
  bizId?: string
}

export type AliyunSendSms = (
  body: AliyunSendSmsBody,
) => Promise<AliyunSendSmsResult>

/** Maps a verification code onto SendSms. The HTTP client is injected. */
export function createAliyunSmsSender(opts: {
  signName: string
  templateCode: string
  send: AliyunSendSms
}): SmsSender {
  return {
    async sendVerification(input: SmsSendInput): Promise<SmsSendResult> {
      const result = await opts.send({
        phoneNumbers: input.phoneNational,
        signName: opts.signName,
        templateCode: opts.templateCode,
        templateParam: JSON.stringify({ code: input.code }),
      })
      if (result.code !== 'OK' || !result.bizId) {
        throw AppError.internal('短信服务暂不可用')
      }
      return { bizId: result.bizId }
    },
  }
}

/**
 * Official Dysmsapi client. Credentials come from the process env, never from a request.
 * SendSms is the same call the operator skill documents: sign, template, `{"code":"..."}`.
 */
export async function createAliyunSdkSend(opts: {
  accessKeyId: string
  accessKeySecret: string
  regionId: string
}): Promise<AliyunSendSms> {
  const config = new $OpenApiUtil.Config({
    accessKeyId: opts.accessKeyId,
    accessKeySecret: opts.accessKeySecret,
    regionId: opts.regionId,
    endpoint: 'dysmsapi.aliyuncs.com',
    readTimeout: 3000,
  })
  const Client = DysmsClient as unknown as new (
    config: $OpenApiUtil.Config,
  ) => {
    sendSmsWithOptions(
      request: SendSmsRequest,
      runtime: RuntimeOptions,
    ): Promise<{ body?: { code?: string; message?: string; bizId?: string } }>
  }
  const client = new Client(config)
  return async (body) => {
    const request = new SendSmsRequest({
      phoneNumbers: body.phoneNumbers,
      signName: body.signName,
      templateCode: body.templateCode,
      templateParam: body.templateParam,
    })
    const runtime = new RuntimeOptions({ readTimeout: 3000 })
    const response = await client.sendSmsWithOptions(request, runtime)
    return {
      code: response.body?.code,
      message: response.body?.message,
      bizId: response.body?.bizId,
    }
  }
}
