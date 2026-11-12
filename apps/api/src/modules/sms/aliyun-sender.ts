import DysmsClient, { SendSmsRequest } from '@alicloud/dysmsapi20170525'
import { $OpenApiUtil } from '@alicloud/openapi-core'
import { RuntimeOptions } from '@darabonba/typescript'
import type { SmsCodePurpose } from '@vertexidea/shared'
import { VertexErrorCode } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { SMS_CODE_MINUTES } from './catalog.js'
import type { SmsGateway, SmsSendInput, SmsSendResult } from './sender.js'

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

const FREQUENCY = new Set([
  'FREQUENCY_FAIL',
  'biz.FREQUENCY',
  'BUSINESS_LIMIT_CONTROL',
  'isv.BUSINESS_LIMIT_CONTROL',
])

export function aliyunSmsFailure(code: string | undefined): AppError {
  if (code && FREQUENCY.has(code)) {
    return new AppError(VertexErrorCode.RATE_LIMIT, '请稍后再试')
  }
  return AppError.internal('短信服务暂不可用')
}

/** Maps a verification code onto SendSms. The HTTP client is injected. */
export function createAliyunSmsSender(opts: {
  signName: string
  templateCode: (purpose: SmsCodePurpose) => string
  send: AliyunSendSms
}): SmsGateway {
  return {
    async sendVerification(input: SmsSendInput): Promise<SmsSendResult> {
      if (!input.code) throw AppError.internal('短信服务暂不可用')
      const result = await opts.send({
        phoneNumbers: input.phoneNational,
        signName: opts.signName,
        templateCode: opts.templateCode(input.purpose),
        templateParam: JSON.stringify({
          code: input.code,
          time: SMS_CODE_MINUTES,
        }),
      })
      if (result.code !== 'OK' || !result.bizId) {
        throw aliyunSmsFailure(result.code)
      }
      return { bizId: result.bizId }
    },
  }
}

/**
 * Official Dysmsapi client. Credentials come from the process env, never from a request.
 * SendSms is the same call the operator skill documents: sign, template, `{"code","time"}`.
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
    readTimeout: 8000,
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
    const runtime = new RuntimeOptions({ readTimeout: 8000 })
    const response = await client.sendSmsWithOptions(request, runtime)
    return {
      code: response.body?.code,
      message: response.body?.message,
      bizId: response.body?.bizId,
    }
  }
}
