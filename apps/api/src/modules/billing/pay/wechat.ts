import { createDecipheriv, createSign, createVerify, randomBytes } from 'node:crypto'
import { asPem, asVerifyMaterial, hasMaterial } from './pem.js'
import {
  PayGatewayError,
  type ChannelSnapshot,
  type PayGateway,
  type PayPrecreate,
} from './types.js'

const DEFAULT_API = 'https://api.mch.weixin.qq.com'

export type WechatConfig = {
  appId?: string
  mchId?: string
  mchSerial?: string
  privateKey?: string
  platformSerial?: string
  platformCert?: string
  apiBase?: string
  notifyUrl?: string
}

type WechatJson = Record<string, unknown>

export function createWechatGateway(config: WechatConfig): PayGateway {
  const appId = config.appId?.trim() ?? ''
  const mchId = config.mchId?.trim() ?? ''
  const mchSerial = config.mchSerial?.trim() ?? ''
  const privateKey = asPem(config.privateKey ?? '', 'PRIVATE KEY')
  const platformSerial = config.platformSerial?.trim() ?? ''
  const platformCert = asVerifyMaterial(config.platformCert ?? '')
  const apiBase = (config.apiBase?.trim() || DEFAULT_API).replace(/\/$/, '')
  const notifyUrl = config.notifyUrl?.trim() ?? ''
  const available =
    hasMaterial(
      appId,
      mchId,
      mchSerial,
      privateKey,
      platformSerial,
      platformCert,
      notifyUrl,
    ) &&
    apiBase.startsWith('https://') &&
    /^https:\/\//.test(notifyUrl)

  const creds = {
    appId,
    mchId,
    mchSerial,
    privateKey,
    platformSerial,
    platformCert,
    apiBase,
    notifyUrl,
  }

  return {
    channel: 'wechat',
    available,
    async precreate(input): Promise<PayPrecreate> {
      const path = '/v3/pay/transactions/native'
      const body = JSON.stringify({
        appid: appId,
        mchid: mchId,
        description: input.subject,
        out_trade_no: input.orderId,
        notify_url: notifyUrl,
        time_expire: formatWechatTime(input.expiresAt),
        amount: { total: input.amountFen, currency: 'CNY' },
      })
      const json = await request(creds, 'POST', path, body)
      const codeUrl = readString(json, 'code_url')
      if (!codeUrl) throw new PayGatewayError('微信未返回收款码')
      return { codeUrl, providerTradeNo: null }
    },
    async query(orderId): Promise<ChannelSnapshot> {
      const path = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderId)}?mchid=${encodeURIComponent(mchId)}`
      const json = await request(creds, 'GET', path, '')
      if (readString(json, 'code') === 'ORDER_NOT_EXIST' || readString(json, 'code') === 'ORDERNOTEXIST') {
        return { state: 'not_found' }
      }
      const tradeState = readString(json, 'trade_state')
      if (tradeState === 'SUCCESS') {
        const amount = readAmountFen(json)
        if (amount == null) throw new PayGatewayError('微信金额无法识别')
        return {
          state: 'paid',
          amountFen: amount,
          providerTradeNo: readString(json, 'transaction_id'),
        }
      }
      if (tradeState === 'USERPAYING') return { state: 'scanned' }
      if (tradeState === 'CLOSED' || tradeState === 'REVOKED') return { state: 'closed' }
      if (tradeState === 'PAYERROR' || tradeState === 'REFUND') {
        return { state: 'failed', reason: '微信支付未完成' }
      }
      return { state: 'pending' }
    },
    async close(orderId): Promise<void> {
      const path = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(orderId)}/close`
      const body = JSON.stringify({ mchid: mchId })
      const json = await request(creds, 'POST', path, body)
      const code = readString(json, 'code')
      if (!code || code === 'ORDER_CLOSED' || code === 'ORDERNOTEXIST' || code === 'ORDER_NOT_EXIST') {
        return
      }
      throw new PayGatewayError(readString(json, 'message') || '微信关单失败')
    },
  }
}

type WechatCreds = {
  mchId: string
  mchSerial: string
  privateKey: string
  platformSerial: string
  platformCert: string
  apiBase: string
}

async function request(
  creds: WechatCreds,
  method: 'GET' | 'POST',
  path: string,
  body: string,
): Promise<WechatJson> {
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const nonce = randomBytes(16).toString('hex')
  const message = `${method}\n${path}\n${timestamp}\n${nonce}\n${body}\n`
  const signature = sign(creds.privateKey, message)
  const authorization =
    `WECHATPAY2-SHA256-RSA2048 mchid="${creds.mchId}",` +
    `nonce_str="${nonce}",signature="${signature}",` +
    `timestamp="${timestamp}",serial_no="${creds.mchSerial}"`
  const response = await fetch(`${creds.apiBase}${path}`, {
    method,
    headers: {
      Authorization: authorization,
      Accept: 'application/json',
      'User-Agent': 'vertexidea-pay',
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    body: method === 'GET' ? undefined : body,
    signal: AbortSignal.timeout(12_000),
  })
  const raw = await response.text()
  if (response.status === 204 || raw === '') return {}
  if (!verifyWechatResponse((name) => response.headers.get(name), raw, creds)) {
    throw new PayGatewayError('微信验签失败，请核对平台证书或微信支付公钥')
  }
  let json: WechatJson
  try {
    json = JSON.parse(raw) as WechatJson
  } catch {
    throw new PayGatewayError('微信响应无法解析')
  }
  if (response.status === 404) return json
  if (response.status >= 400) {
    throw new PayGatewayError(readString(json, 'message') || '微信请求失败')
  }
  return json
}

export function verifyWechatResponse(
  getHeader: (name: string) => string | null,
  rawBody: string,
  creds: { platformSerial: string; platformCert: string },
): boolean {
  const timestamp = getHeader('wechatpay-timestamp') ?? ''
  const nonce = getHeader('wechatpay-nonce') ?? ''
  const signature = getHeader('wechatpay-signature') ?? ''
  const serial = getHeader('wechatpay-serial') ?? ''
  if (!timestamp || !nonce || !signature || !serial) return false
  if (serial.toLowerCase() !== creds.platformSerial.toLowerCase()) return false
  const skew = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!Number.isFinite(skew) || skew > 300) return false
  return verify(creds.platformCert, `${timestamp}\n${nonce}\n${rawBody}\n`, signature)
}

function sign(privateKey: string, message: string): string {
  const signer = createSign('RSA-SHA256')
  signer.update(message)
  return signer.sign(privateKey, 'base64')
}

function verify(publicKey: string, message: string, signature: string): boolean {
  const verifier = createVerify('RSA-SHA256')
  verifier.update(message)
  try {
    return verifier.verify(publicKey, signature, 'base64')
  } catch {
    return false
  }
}

function formatWechatTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00'
  const hour = pick('hour') === '24' ? '00' : pick('hour')
  return `${pick('year')}-${pick('month')}-${pick('day')}T${hour}:${pick('minute')}:${pick('second')}+08:00`
}

function readString(node: WechatJson, key: string): string | null {
  const value = node[key]
  return typeof value === 'string' && value ? value : null
}

export function decryptWechatResource(
  apiV3Key: string,
  resource: { ciphertext?: string; nonce?: string; associated_data?: string },
): string {
  const key = Buffer.from(apiV3Key, 'utf8')
  if (key.length !== 32) throw new PayGatewayError('微信密钥长度不正确')
  if (!resource.ciphertext || !resource.nonce) {
    throw new PayGatewayError('微信通知缺少密文')
  }
  const buf = Buffer.from(resource.ciphertext, 'base64')
  const authTag = buf.subarray(buf.length - 16)
  const data = buf.subarray(0, buf.length - 16)
  const decipher = createDecipheriv('aes-256-gcm', key, resource.nonce)
  decipher.setAuthTag(authTag)
  if (resource.associated_data) {
    decipher.setAAD(Buffer.from(resource.associated_data))
  }
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

function readAmountFen(node: WechatJson): number | null {
  return readPaidAmountFen(node.amount)
}

/** Fen from a WeChat amount object. A missing currency is accepted; anything else is not CNY. */
export function readPaidAmountFen(amount: unknown): number | null {
  if (!amount || typeof amount !== 'object') return null
  const total = (amount as { total?: unknown }).total
  const currency = (amount as { currency?: unknown }).currency
  if (currency != null && currency !== 'CNY') return null
  if (typeof total !== 'number' || !Number.isInteger(total) || total <= 0) return null
  return total
}
