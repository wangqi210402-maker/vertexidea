import { describe, expect, it } from 'vitest'
import { VertexErrorCode } from '@vertexidea/shared'
import { createPnvsSmsGateway, type PnvsRpc } from './pnvs-sender.js'

function rpc(handler: PnvsRpc): PnvsRpc {
  return handler
}

describe('createPnvsSmsGateway', () => {
  it('asks Aliyun to generate the code for the purpose scheme', async () => {
    const calls: Array<{ action: string; query: Record<string, unknown> }> = []
    const gateway = createPnvsSmsGateway({
      call: rpc(async (action, query) => {
        calls.push({ action, query })
        return { Code: 'OK', Model: { BizId: 'biz-9' } }
      }),
    })
    const result = await gateway.sendVerification({
      phoneNational: '17602891492',
      purpose: 'change_new',
    })
    expect(result).toEqual({ bizId: 'biz-9' })
    expect(calls[0]?.action).toBe('SendSmsVerifyCode')
    expect(calls[0]?.query).toMatchObject({
      PhoneNumber: '17602891492',
      SignName: '恒创联众',
      TemplateCode: '100004',
      SchemeName: 'change_new',
      TemplateParam: '{"code":"##code##","min":"10"}',
      CodeLength: 6,
      ValidTime: 600,
      ReturnVerifyCode: false,
    })
  })

  it('accepts only PASS from the check API', async () => {
    const gateway = createPnvsSmsGateway({
      call: rpc(async (_action, query) => ({
        Code: 'OK',
        Model: { VerifyResult: query.VerifyCode === '665402' ? 'PASS' : 'UNKNOWN' },
      })),
    })
    await expect(
      gateway.checkVerification?.({
        phoneNational: '17602891492',
        purpose: 'register',
        code: '000000',
      }),
    ).resolves.toBe(false)
    await expect(
      gateway.checkVerification?.({
        phoneNational: '17602891492',
        purpose: 'register',
        code: '665402',
      }),
    ).resolves.toBe(true)
  })

  it('maps a frequency rejection to the retry message', async () => {
    const gateway = createPnvsSmsGateway({
      call: rpc(async () => ({ Code: 'FREQUENCY_FAIL', Message: 'limit' })),
    })
    await expect(
      gateway.sendVerification({
        phoneNational: '17602891492',
        purpose: 'register',
      }),
    ).rejects.toMatchObject({ code: VertexErrorCode.RATE_LIMIT })
  })

  it('maps biz.FREQUENCY to the retry message', async () => {
    const gateway = createPnvsSmsGateway({
      call: rpc(async () => ({ Code: 'biz.FREQUENCY', Message: 'check frequency failed' })),
    })
    await expect(
      gateway.sendVerification({
        phoneNational: '17602891492',
        purpose: 'register',
      }),
    ).rejects.toMatchObject({ code: VertexErrorCode.RATE_LIMIT })
  })
})
