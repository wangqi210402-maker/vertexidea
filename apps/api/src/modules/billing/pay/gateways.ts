import type { PayChannel } from '@vertexidea/shared'
import { ApiPath } from '@vertexidea/shared'
import type { AppConfig } from '../../../config/env.js'
import { createAlipayGateway } from './alipay.js'
import { createWechatGateway } from './wechat.js'
import { closedGateway, type PayGateway } from './types.js'

export type PayGateways = Record<PayChannel, PayGateway>

/** Merchant material after env and the saved admin profile are merged. */
export type PayMaterial = {
  notifyBase: string
  alipayAppId: string
  alipayPrivateKey: string
  alipayPublicKey: string
  alipayGateway: string
  wechatAppId: string
  wechatMchId: string
  wechatMchSerial: string
  wechatPrivateKey: string
  wechatPlatformSerial: string
  wechatPlatformCert: string
  wechatApiV3Key: string
  wechatApiBase: string
}

export function emptyPayMaterial(): PayMaterial {
  return {
    notifyBase: '',
    alipayAppId: '',
    alipayPrivateKey: '',
    alipayPublicKey: '',
    alipayGateway: '',
    wechatAppId: '',
    wechatMchId: '',
    wechatMchSerial: '',
    wechatPrivateKey: '',
    wechatPlatformSerial: '',
    wechatPlatformCert: '',
    wechatApiV3Key: '',
    wechatApiBase: '',
  }
}

export function payMaterialFromConfig(config: AppConfig): PayMaterial {
  return {
    notifyBase: config.PAY_NOTIFY_BASE?.trim().replace(/\/+$/, '') ?? '',
    alipayAppId: config.ALIPAY_APP_ID?.trim() ?? '',
    alipayPrivateKey: config.ALIPAY_PRIVATE_KEY?.trim() ?? '',
    alipayPublicKey: config.ALIPAY_PUBLIC_KEY?.trim() ?? '',
    alipayGateway: config.ALIPAY_GATEWAY?.trim() ?? '',
    wechatAppId: config.WECHAT_APP_ID?.trim() ?? '',
    wechatMchId: config.WECHAT_MCH_ID?.trim() ?? '',
    wechatMchSerial: config.WECHAT_MCH_SERIAL?.trim() ?? '',
    wechatPrivateKey: config.WECHAT_PRIVATE_KEY?.trim() ?? '',
    wechatPlatformSerial: config.WECHAT_PLATFORM_SERIAL?.trim() ?? '',
    wechatPlatformCert: config.WECHAT_PLATFORM_CERT?.trim() ?? '',
    wechatApiV3Key: config.WECHAT_API_V3_KEY?.trim() ?? '',
    wechatApiBase: config.WECHAT_API_BASE?.trim() ?? '',
  }
}

export function buildPayGateways(
  material: PayMaterial,
  options?: { log?: boolean },
): PayGateways {
  const notifyBase = material.notifyBase.trim().replace(/\/+$/, '')
  const alipay = createAlipayGateway({
    appId: material.alipayAppId,
    privateKey: material.alipayPrivateKey,
    alipayPublicKey: material.alipayPublicKey,
    gateway: material.alipayGateway,
    notifyUrl: notifyBase ? `${notifyBase}${ApiPath.payAlipayNotify}` : '',
    returnBase: notifyBase,
  })
  const wechat = createWechatGateway({
    appId: material.wechatAppId,
    mchId: material.wechatMchId,
    mchSerial: material.wechatMchSerial,
    privateKey: material.wechatPrivateKey,
    platformSerial: material.wechatPlatformSerial,
    platformCert: material.wechatPlatformCert,
    apiBase: material.wechatApiBase,
    notifyUrl: notifyBase ? `${notifyBase}${ApiPath.payWechatNotify}` : '',
  })
  if (options?.log !== false) {
    if (!alipay.available) console.info('[pay] alipay unavailable')
    if (!wechat.available) console.info('[pay] wechat unavailable')
  }
  return {
    alipay: alipay.available ? alipay : closedGateway('alipay'),
    wechat: wechat.available ? wechat : closedGateway('wechat'),
  }
}
