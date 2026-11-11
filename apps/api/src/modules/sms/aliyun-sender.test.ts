import { describe, expect, it } from 'vitest'
import { createAliyunSmsSender, type AliyunSendSmsBody } from './aliyun-sender.js'

describe('createAliyunSmsSender', () => {
  it('sends the domestic number and a code template param', async () => {
    const calls: AliyunSendSmsBody[] = []
    const sender = createAliyunSmsSender({
      signName: '顶点',
      templateCode: 'SMS_100',
      send: async (body) => {
        calls.push(body)
        return { code: 'OK', bizId: 'biz-1', message: 'OK' }
      },
    })
    const result = await sender.sendVerification({
      phoneNational: '13800000001',
      code: '654321',
    })
    expect(result).toEqual({ bizId: 'biz-1' })
    expect(calls).toEqual([
      {
        phoneNumbers: '13800000001',
        signName: '顶点',
        templateCode: 'SMS_100',
        templateParam: '{"code":"654321"}',
      },
    ])
  })

  it('rejects a gateway response that is not OK', async () => {
    const sender = createAliyunSmsSender({
      signName: '顶点',
      templateCode: 'SMS_100',
      send: async () => ({ code: 'isv.BUSINESS_LIMIT_CONTROL', message: 'limit' }),
    })
    await expect(
      sender.sendVerification({ phoneNational: '13800000001', code: '654321' }),
    ).rejects.toThrow('短信服务暂不可用')
  })
})
