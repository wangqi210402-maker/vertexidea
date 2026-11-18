import { createSign, createVerify } from 'node:crypto'
import { fenToYuanString, yuanStringToFen } from '@vertexidea/shared'
import { asPem, asVerifyMaterial, hasMaterial } from './pem.js'
import { PayGatewayError, type ChannelSnapshot, type PayGateway, type PayPrecreate } from './types.js'

const DEFAULT_GATEWAY = 'https://openapi.alipay.com/gateway.do'

export type AlipayConfig = {
  appId?: string
  privateKey?: string
  alipayPublicKey?: string
  gateway?: string
  notifyUrl?: string
  /** Public site origin. Used only as the browser return address. */
  returnBase?: string
}

type AlipayNode = Record<string, unknown>

export function createAlipayGateway(config: AlipayConfig): PayGateway {
  const appId = config.appId?.trim() ?? ''
  const privateKey = asPem(config.privateKey ?? '', 'PRIVATE KEY')
  const publicKey = asVerifyMaterial(config.alipayPublicKey ?? '')
  const gateway = (config.gateway?.trim() || DEFAULT_GATEWAY).replace(/\/$/, '')
  const notifyUrl = config.notifyUrl?.trim() ?? ''
  const returnBase = config.returnBase?.trim().replace(/\/+$/, '') ?? ''
  // Polling can credit a paid order when no public callback URL is configured.
  const available =
    hasMaterial(appId, privateKey, publicKey) && gateway.startsWith('https://')

  return {
    channel: 'alipay',
    available,
    async precreate(input): Promise<PayPrecreate> {
      const params: Record<string, string> = {
        app_id: appId,
        method: 'alipay.trade.page.pay',
        format: 'JSON',
        charset: 'utf-8',
        sign_type: 'RSA2',
        timestamp: formatAlipayTime(new Date()),
        version: '1.0',
        biz_content: JSON.stringify({
          out_trade_no: input.orderId,
          total_amount: fenToYuanString(input.amountFen),
          subject: input.subject,
          product_code: 'FAST_INSTANT_TRADE_PAY',
          timeout_express: '15m',
        }),
      }
      if (/^https:\/\//.test(notifyUrl)) params.notify_url = notifyUrl
      const returnUrl = checkoutReturnUrl(returnBase, input.orderId)
      if (returnUrl) params.return_url = returnUrl
      params.sign = signParams(params, privateKey)
      const target = new URL(gateway)
      for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value)
      return { codeUrl: target.toString(), providerTradeNo: null }
    },
    async query(orderId): Promise<ChannelSnapshot> {
      const node = await call(gateway, privateKey, publicKey, {
        appId,
        method: 'alipay.trade.query',
        biz: { out_trade_no: orderId },
      })
      if (readString(node, 'code') === '40004') {
        const sub = readString(node, 'sub_code')
        if (sub === 'ACQ.TRADE_NOT_EXIST') return { state: 'not_found' }
      }
      assertOk(node, '支付宝查单失败')
      const status = readString(node, 'trade_status')
      if (status === 'TRADE_SUCCESS' || status === 'TRADE_FINISHED') {
        const amount = yuanStringToFen(readString(node, 'total_amount') ?? '')
        if (amount == null) throw new PayGatewayError('支付宝金额无法识别')
        return {
          state: 'paid',
          amountFen: amount,
          providerTradeNo: readString(node, 'trade_no'),
        }
      }
      if (status === 'TRADE_CLOSED') return { state: 'closed' }
      return { state: 'pending' }
    },
    async close(orderId): Promise<void> {
      const node = await call(gateway, privateKey, publicKey, {
        appId,
        method: 'alipay.trade.close',
        biz: { out_trade_no: orderId },
      })
      if (readString(node, 'code') === '10000') return
      if (readString(node, 'sub_code') === 'ACQ.TRADE_NOT_EXIST') return
      throw new PayGatewayError(readString(node, 'sub_msg') || '支付宝关单失败')
    },
  }
}

export async function verifyAlipayNotify(
  params: Record<string, string>,
  alipayPublicKey: string,
): Promise<boolean> {
  const sign = params.sign?.replace(/ /g, '+')
  if (!sign) return false
  const publicKey = asVerifyMaterial(alipayPublicKey)
  const content = signContent(params, new Set(['sign', 'sign_type']))
  return verifyRaw(content, sign, publicKey)
}

async function call(
  gateway: string,
  privateKey: string,
  publicKey: string,
  input: {
    appId: string
    method: string
    notifyUrl?: string
    biz: Record<string, string>
  },
): Promise<AlipayNode> {
  const params: Record<string, string> = {
    app_id: input.appId,
    method: input.method,
    format: 'JSON',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: formatAlipayTime(new Date()),
    version: '1.0',
    biz_content: JSON.stringify(input.biz),
  }
  if (input.notifyUrl && /^https:\/\//.test(input.notifyUrl)) {
    params.notify_url = input.notifyUrl
  }
  params.sign = signParams(params, privateKey)
  const response = await fetch(gateway, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(12_000),
  })
  const raw = await response.text()
  const nodeName = input.method.replace(/\./g, '_') + '_response'
  const signed = extractJsonObject(raw, nodeName)
  let parsed: { sign?: string }
  try {
    parsed = JSON.parse(raw) as { sign?: string }
  } catch {
    throw new PayGatewayError('支付宝响应无法解析')
  }
  if (!signed || !parsed.sign || !verifyRaw(signed, parsed.sign, publicKey)) {
    throw new PayGatewayError('支付宝验签失败，请核对支付宝公钥')
  }
  return JSON.parse(signed) as AlipayNode
}

function checkoutReturnUrl(base: string, orderId: string): string {
  if (!/^https:\/\//.test(base)) return ''
  return `${base}/wallet/pay?order=${orderId}`
}

function assertOk(node: AlipayNode, fallback: string): void {
  if (readString(node, 'code') === '10000') return
  throw new PayGatewayError(readString(node, 'sub_msg') || fallback)
}

function signParams(params: Record<string, string>, privateKey: string): string {
  const signer = createSign('RSA-SHA256')
  signer.update(signContent(params, new Set(['sign'])), 'utf8')
  return signer.sign(privateKey, 'base64')
}

function verifyRaw(content: string, signature: string, publicKey: string): boolean {
  const verifier = createVerify('RSA-SHA256')
  verifier.update(content, 'utf8')
  try {
    return verifier.verify(publicKey, signature, 'base64')
  } catch {
    return false
  }
}

function signContent(
  params: Record<string, string>,
  skip: Set<string>,
): string {
  return Object.keys(params)
    .filter((key) => !skip.has(key) && params[key] !== '')
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&')
}

function formatAlipayTime(date: Date): string {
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
  return `${pick('year')}-${pick('month')}-${pick('day')} ${hour}:${pick('minute')}:${pick('second')}`
}

/** Alipay signs the raw JSON object, not a re-serialized copy. */
function extractJsonObject(raw: string, key: string): string | null {
  const marker = `"${key}"`
  const at = raw.indexOf(marker)
  if (at < 0) return null
  const start = raw.indexOf('{', at + marker.length)
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i]
    if (inString) {
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return raw.slice(start, i + 1)
    }
  }
  return null
}

function readString(node: AlipayNode, key: string): string | null {
  const value = node[key]
  return typeof value === 'string' && value ? value : null
}
