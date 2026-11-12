import OpenApiClient, { $OpenApiUtil } from '@alicloud/openapi-core'
import { RuntimeOptions } from '@darabonba/typescript'
import {
  PNVS_SMS_SIGN,
  SMS_CODE_MINUTES,
  SMS_CODE_VALID_SEC,
  pnvsSmsTemplate,
} from './catalog.js'
import { aliyunSmsFailure } from './aliyun-sender.js'
import type { SmsCheckInput, SmsGateway, SmsSendInput, SmsSendResult } from './sender.js'

export type PnvsRpc = (
  action: 'SendSmsVerifyCode' | 'CheckSmsVerifyCode',
  query: Record<string, string | number | boolean>,
) => Promise<Record<string, unknown>>

function read(body: Record<string, unknown>, name: string): unknown {
  if (name in body) return body[name]
  const camel = name.charAt(0).toLowerCase() + name.slice(1)
  return body[camel]
}

function modelOf(body: Record<string, unknown>): Record<string, unknown> {
  const model = read(body, 'Model')
  return model && typeof model === 'object' ? (model as Record<string, unknown>) : {}
}

/** Gifted SMS authentication. Aliyun generates and checks the code. */
export function createPnvsSmsGateway(opts: {
  signName?: string
  call: PnvsRpc
}): SmsGateway {
  const signName = opts.signName ?? PNVS_SMS_SIGN
  return {
    async sendVerification(input: SmsSendInput): Promise<SmsSendResult> {
      const body = await opts.call('SendSmsVerifyCode', {
        PhoneNumber: input.phoneNational,
        SignName: signName,
        TemplateCode: pnvsSmsTemplate(input.purpose),
        TemplateParam: JSON.stringify({
          code: '##code##',
          min: SMS_CODE_MINUTES,
        }),
        SchemeName: input.purpose,
        CountryCode: '86',
        CodeLength: 6,
        CodeType: 1,
        ValidTime: SMS_CODE_VALID_SEC,
        ReturnVerifyCode: false,
        AutoRetry: 1,
        Interval: 60,
        DuplicatePolicy: 1,
      })
      const code = typeof read(body, 'Code') === 'string' ? String(read(body, 'Code')) : ''
      const bizId = read(modelOf(body), 'BizId')
      if (code !== 'OK' || typeof bizId !== 'string' || !bizId) {
        throw aliyunSmsFailure(code)
      }
      return { bizId }
    },
    async checkVerification(input: SmsCheckInput): Promise<boolean> {
      const body = await opts.call('CheckSmsVerifyCode', {
        PhoneNumber: input.phoneNational,
        VerifyCode: input.code,
        SchemeName: input.purpose,
        CountryCode: '86',
        CaseAuthPolicy: 1,
      })
      const code = typeof read(body, 'Code') === 'string' ? String(read(body, 'Code')) : ''
      if (code !== 'OK') throw aliyunSmsFailure(code)
      return read(modelOf(body), 'VerifyResult') === 'PASS'
    },
  }
}

type OpenApiCtor = new (config: $OpenApiUtil.Config) => {
  callApi(
    params: $OpenApiUtil.Params,
    request: $OpenApiUtil.OpenApiRequest,
    runtime: RuntimeOptions,
  ): Promise<{ body?: Record<string, unknown> }>
}

const queryOf = (
  $OpenApiUtil as unknown as {
    default: {
      query: (filter: Record<string, unknown>) => Record<string, string>
    }
  }
).default.query

/** Dypnsapi RPC. Credentials stay in the process; nothing is logged. */
export function createPnvsRpc(opts: {
  accessKeyId: string
  accessKeySecret: string
  regionId: string
}): PnvsRpc {
  // CJS interop: default import is the module namespace; Client is `.default`.
  const Client = (
    (OpenApiClient as unknown as { default?: OpenApiCtor }).default ??
    (OpenApiClient as unknown as OpenApiCtor)
  ) as OpenApiCtor
  const client = new Client(
    new $OpenApiUtil.Config({
      accessKeyId: opts.accessKeyId,
      accessKeySecret: opts.accessKeySecret,
      regionId: opts.regionId,
      endpoint: 'dypnsapi.aliyuncs.com',
      readTimeout: 8000,
    }),
  )
  return async (action, query) => {
    try {
      const response = await client.callApi(
        new $OpenApiUtil.Params({
          action,
          version: '2017-05-25',
          protocol: 'HTTPS',
          pathname: '/',
          method: 'POST',
          authType: 'AK',
          style: 'RPC',
          reqBodyType: 'formData',
          bodyType: 'json',
        }),
        new $OpenApiUtil.OpenApiRequest({
          query: queryOf(query),
        }),
        new RuntimeOptions({ readTimeout: 8000 }),
      )
      return response.body ?? {}
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : ''
      // Keep vendor code in logs for ops; clients still see a safe message.
      console.error('[sms/pnvs]', action, code || 'UNKNOWN', err instanceof Error ? err.message : err)
      throw aliyunSmsFailure(code)
    }
  }
}
