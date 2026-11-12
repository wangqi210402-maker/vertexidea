import { describe, expect, it } from 'vitest'
import { VertexErrorCode } from '@vertexidea/shared'
import { createAliyunSmsSender, type AliyunSendSmsBody } from './aliyun-sender.js'
import { vertexSmsTemplate } from './catalog.js'

describe('createAliyunSmsSender', () => {
  it('sends the purpose template with the code and a 10 minute lifetime', async () => {
    const calls: AliyunSendSmsBody[] = []
    const sender = createAliyunSmsSender({
      signName: '重庆顶点创想科技',
      templateCode: vertexSmsTemplate,
      send: async (body) => {
        calls.push(body)
        return { code: 'OK', bizId: 'biz-1', message: 'OK' }
      },
    })
    const result = await sender.sendVerification({
      phoneNational: '13800000001',
      purpose: 'reset_password',
      code: '654321',
    })
    expect(result).toEqual({ bizId: 'biz-1' })
    expect(calls).toEqual([
      {
        phoneNumbers: '13800000001',
        signName: '重庆顶点创想科技',
        templateCode: 'SMS_512673298',
        templateParam: '{"code":"654321","time":"10"}',
      },
    ])
  })

  it('rejects a gateway response that is not OK', async () => {
    const sender = createAliyunSmsSender({
      signName: '重庆顶点创想科技',
      templateCode: vertexSmsTemplate,
      send: async () => ({ code: 'isv.BUSINESS_LIMIT_CONTROL', message: 'limit' }),
    })
    await expect(
      sender.sendVerification({
        phoneNational: '13800000001',
        purpose: 'register',
        code: '654321',
      }),
    ).rejects.toMatchObject({ code: VertexErrorCode.RATE_LIMIT })
  })
})
