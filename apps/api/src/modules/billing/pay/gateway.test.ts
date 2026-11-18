import { createCipheriv, createSign, createVerify, generateKeyPairSync, type KeyObject } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createAlipayGateway, verifyAlipayNotify } from './alipay.js'
import { createWechatGateway, decryptWechatResource, readPaidAmountFen } from './wechat.js'

describe('pay gateways', () => {
  it('opens Alipay from merchant keys and stays closed without them', () => {
    expect(
      createAlipayGateway({
        appId: '2021000000000000',
        privateKey: 'private',
        alipayPublicKey: 'public',
        gateway: 'https://openapi.alipay.com/gateway.do',
      }).available,
    ).toBe(true)
    expect(
      createAlipayGateway({
        appId: '2021000000000000',
        privateKey: 'private',
        gateway: 'https://openapi.alipay.com/gateway.do',
      }).available,
    ).toBe(false)
  })

  it('keeps WeChat closed until the merchant key and https callback exist', () => {
    const base = {
      appId: 'wx123',
      mchId: '1900000001',
      mchSerial: 'SERIAL',
      privateKey: 'private',
      platformSerial: 'SERIAL',
      platformCert: 'cert',
      apiBase: 'https://api.mch.weixin.qq.com',
    }
    expect(createWechatGateway(base).available).toBe(false)
    expect(
      createWechatGateway({
        ...base,
        notifyUrl: 'https://app.example.com/api/v0/pay/wechat/notify',
      }).available,
    ).toBe(true)
  })

  it('accepts an Alipay notify only when the signature matches', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
    const params: Record<string, string> = {
      out_trade_no: `rch_${'a'.repeat(24)}`,
      trade_status: 'TRADE_SUCCESS',
      total_amount: '10.00',
      trade_no: '2026111722001',
      sign_type: 'RSA2',
    }
    const content = Object.keys(params)
      .filter((key) => key !== 'sign' && key !== 'sign_type' && params[key])
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&')
    const signer = createSign('RSA-SHA256')
    signer.update(content, 'utf8')
    params.sign = signer.sign(privateKey, 'base64')
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()

    expect(await verifyAlipayNotify(params, pem)).toBe(true)
    const headerless = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
    expect(await verifyAlipayNotify(params, headerless)).toBe(true)
    expect(params.sign.includes('+')).toBe(true)
    expect(
      await verifyAlipayNotify({ ...params, sign: params.sign.replace(/\+/g, ' ') }, pem),
    ).toBe(true)
    expect(await verifyAlipayNotify({ ...params, total_amount: '9.99' }, pem)).toBe(false)
    expect(await verifyAlipayNotify({ ...params, sign: '' }, pem)).toBe(false)
  })

  it('decrypts a WeChat notify resource with the api v3 key', () => {
    const key = Buffer.from('a'.repeat(32), 'utf8')
    const nonce = Buffer.from('b'.repeat(12), 'utf8')
    const plain = JSON.stringify({
      out_trade_no: `rch_${'b'.repeat(24)}`,
      trade_state: 'SUCCESS',
      amount: { total: 1000, currency: 'CNY' },
    })
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(Buffer.from('transaction'))
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    const ciphertext = Buffer.concat([encrypted, cipher.getAuthTag()]).toString('base64')

    expect(
      decryptWechatResource(key.toString('utf8'), {
        ciphertext,
        nonce: nonce.toString('utf8'),
        associated_data: 'transaction',
      }),
    ).toBe(plain)
    expect(() =>
      decryptWechatResource('short', {
        ciphertext,
        nonce: nonce.toString('utf8'),
      }),
    ).toThrow(/密钥长度/)
    expect(readPaidAmountFen({ total: 3000 })).toBe(3000)
    expect(readPaidAmountFen({ total: 3000, currency: 'CNY' })).toBe(3000)
    expect(readPaidAmountFen({ total: 3000, currency: 'USD' })).toBeNull()
    expect(readPaidAmountFen({ total: 10.5, currency: 'CNY' })).toBeNull()
  })

  it('builds a signed Alipay checkout URL and does not call the gateway', async () => {
    const merchant = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const original = globalThis.fetch
    globalThis.fetch = (() => {
      throw new Error('checkout must not call the gateway')
    }) as typeof fetch
    try {
      const created = await alipayGateway(merchant.privateKey, merchant.publicKey).precreate({
        orderId: `rch_${'a'.repeat(24)}`,
        amountFen: 1000,
        subject: '顶点创想积分充值',
        expiresAt: new Date(Date.now() + 60_000),
      })
      const url = new URL(created.codeUrl)
      expect(`${url.origin}${url.pathname}`).toBe('https://openapi.alipay.com/gateway.do')
      expect(url.searchParams.get('method')).toBe('alipay.trade.page.pay')
      expect(url.searchParams.get('qr_pay_mode')).toBeNull()
      const params = Object.fromEntries(url.searchParams.entries())
      const sign = params.sign ?? ''
      delete params.sign
      const content = Object.keys(params)
        .filter((key) => params[key])
        .sort()
        .map((key) => `${key}=${params[key]}`)
        .join('&')
      const verifier = createVerify('RSA-SHA256')
      verifier.update(content, 'utf8')
      expect(verifier.verify(merchant.publicKey, sign, 'base64')).toBe(true)
      const biz = JSON.parse(params.biz_content ?? '{}') as { product_code?: string }
      expect(biz.product_code).toBe('FAST_INSTANT_TRADE_PAY')
    } finally {
      globalThis.fetch = original
    }
  })

  it('rejects a tampered Alipay query response', async () => {
    const alipay = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const merchant = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const orderId = `rch_${'c'.repeat(24)}`
    const original = globalThis.fetch
    const responseBody = JSON.stringify({
      code: '10000',
      msg: 'Success',
      trade_status: 'TRADE_SUCCESS',
      total_amount: '10.00',
      trade_no: '2026111800001',
    })
    globalThis.fetch = (async () => {
      const raw = `{"alipay_trade_query_response":${responseBody.replace('10.00', '9.99')},"sign":"${signText(alipay.privateKey, responseBody)}"}`
      return new Response(raw, { status: 200 })
    }) as typeof fetch
    try {
      await expect(alipayGateway(merchant.privateKey, alipay.publicKey).query(orderId)).rejects.toThrow(
        /验签失败/,
      )
    } finally {
      globalThis.fetch = original
    }
  })

  it('accepts a WeChat code signed by a platform public key', async () => {
    const platform = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const merchant = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const codeUrl = 'weixin://wxpay/bizpayurl?pr=signed'
    const serial = 'PUB_KEY_ID_TEST'
    const original = globalThis.fetch
    globalThis.fetch = (async (_url, init) => {
      const authorization = new Headers(init?.headers).get('authorization') ?? ''
      const timestamp = /timestamp="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const nonce = /nonce_str="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const signature = /signature="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const body = String(init?.body ?? '')
      const verifier = createVerify('RSA-SHA256')
      verifier.update(`POST\n/v3/pay/transactions/native\n${timestamp}\n${nonce}\n${body}\n`)
      expect(verifier.verify(merchant.publicKey, signature, 'base64')).toBe(true)
      const raw = JSON.stringify({ code_url: codeUrl })
      const responseNonce = 'nonce-platform'
      const responseTime = String(Math.floor(Date.now() / 1000))
      return new Response(raw, {
        status: 200,
        headers: {
          'wechatpay-timestamp': responseTime,
          'wechatpay-nonce': responseNonce,
          'wechatpay-serial': serial,
          'wechatpay-signature': signText(
            platform.privateKey,
            `${responseTime}\n${responseNonce}\n${raw}\n`,
          ),
        },
      })
    }) as typeof fetch
    try {
      const gateway = createWechatGateway({
        appId: 'wx123',
        mchId: '1900000001',
        mchSerial: 'SERIAL',
        privateKey: pem(merchant.privateKey, 'pkcs8'),
        platformSerial: serial,
        platformCert: pem(platform.publicKey, 'spki'),
        apiBase: 'https://api.mch.weixin.qq.com',
        notifyUrl: 'https://app.example.com/api/v0/pay/wechat/notify',
      })
      const created = await gateway.precreate({
        orderId: `rch_${'c'.repeat(24)}`,
        amountFen: 3000,
        subject: '顶点创想积分充值',
        expiresAt: new Date(Date.now() + 60_000),
      })
      expect(created.codeUrl).toBe(codeUrl)
    } finally {
      globalThis.fetch = original
    }
  })

  it('queries WeChat with a signed GET and reads the paid amount', async () => {
    const platform = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const merchant = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const serial = 'PUB_KEY_ID_TEST'
    const orderId = `rch_${'d'.repeat(24)}`
    const original = globalThis.fetch
    globalThis.fetch = (async (url, init) => {
      const headers = new Headers(init?.headers)
      expect(headers.get('content-type')).toBeNull()
      expect(init?.body).toBeUndefined()
      const authorization = headers.get('authorization') ?? ''
      const timestamp = /timestamp="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const nonce = /nonce_str="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const signature = /signature="([^"]+)"/.exec(authorization)?.[1] ?? ''
      const path = new URL(String(url)).pathname + new URL(String(url)).search
      const verifier = createVerify('RSA-SHA256')
      verifier.update(`GET\n${path}\n${timestamp}\n${nonce}\n\n`)
      expect(verifier.verify(merchant.publicKey, signature, 'base64')).toBe(true)
      const raw = JSON.stringify({
        trade_state: 'SUCCESS',
        transaction_id: 'wx-trade',
        amount: { total: 3000, currency: 'CNY' },
      })
      const responseNonce = 'nonce-query'
      const responseTime = String(Math.floor(Date.now() / 1000))
      return new Response(raw, {
        status: 200,
        headers: {
          'wechatpay-timestamp': responseTime,
          'wechatpay-nonce': responseNonce,
          'wechatpay-serial': serial,
          'wechatpay-signature': signText(
            platform.privateKey,
            `${responseTime}\n${responseNonce}\n${raw}\n`,
          ),
        },
      })
    }) as typeof fetch
    try {
      const gateway = createWechatGateway({
        appId: 'wx123',
        mchId: '1900000001',
        mchSerial: 'SERIAL',
        privateKey: pem(merchant.privateKey, 'pkcs8'),
        platformSerial: serial,
        platformCert: pem(platform.publicKey, 'spki'),
        apiBase: 'https://api.mch.weixin.qq.com',
        notifyUrl: 'https://app.example.com/api/v0/pay/wechat/notify',
      })
      await expect(gateway.query(orderId)).resolves.toEqual({
        state: 'paid',
        amountFen: 3000,
        providerTradeNo: 'wx-trade',
      })
    } finally {
      globalThis.fetch = original
    }
  })
})

function alipayGateway(privateKey: KeyObject, publicKey: KeyObject) {
  return createAlipayGateway({
    appId: '2021000000000000',
    privateKey: pem(privateKey, 'pkcs8'),
    alipayPublicKey: pem(publicKey, 'spki'),
    gateway: 'https://openapi.alipay.com/gateway.do',
  })
}

function pem(key: KeyObject, type: 'pkcs8' | 'spki'): string {
  return key.export({ type, format: 'pem' }).toString()
}

function signText(key: KeyObject, content: string): string {
  const signer = createSign('RSA-SHA256')
  signer.update(content, 'utf8')
  return signer.sign(key, 'base64')
}
