import { eq } from 'drizzle-orm'
import {
  POINTS_PER_YUAN,
  type AdminPaySettings,
  type UpdateAdminPaySettings,
} from '@vertexidea/shared'
import { paySettings, type PaySettingsRow } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'
import { AppError } from '../../../http/errors.js'
import {
  decryptSecret,
  encryptSecret,
} from '../../channels/secrets/secret-box.js'
import {
  buildPayGateways,
  type PayGateways,
  type PayMaterial,
} from './gateways.js'

const ROW_ID = 'default'
const CACHE_MS = 5_000

type SecretName =
  | 'alipayPrivateCiphertext'
  | 'alipayPublicCiphertext'
  | 'wechatPrivateCiphertext'
  | 'wechatPlatformCiphertext'
  | 'wechatApiV3Ciphertext'

export class PaySettingsService {
  private rowMissing = false
  private built: { at: number; gateways: PayGateways } | null = null

  constructor(
    private readonly db: Db,
    private readonly masterSecret: string,
    private readonly envMaterial: PayMaterial,
  ) {}

  async getPublic(): Promise<AdminPaySettings> {
    return this.toPublic(await this.resolve())
  }

  async update(input: UpdateAdminPaySettings): Promise<AdminPaySettings> {
    const fields = assertPaySettings(input)
    const existing = await this.readRow()
    if (this.rowMissing) {
      throw AppError.internal('充值配置尚未完成数据库迁移')
    }
    const secrets = {
      alipayPrivateCiphertext: nextCipher(
        existing?.alipayPrivateCiphertext ?? null,
        fields.alipayPrivateKey,
        this.masterSecret,
      ),
      alipayPublicCiphertext: nextCipher(
        existing?.alipayPublicCiphertext ?? null,
        fields.alipayPublicKey,
        this.masterSecret,
      ),
      wechatPrivateCiphertext: nextCipher(
        existing?.wechatPrivateCiphertext ?? null,
        fields.wechatPrivateKey,
        this.masterSecret,
      ),
      wechatPlatformCiphertext: nextCipher(
        existing?.wechatPlatformCiphertext ?? null,
        fields.wechatPlatformCert,
        this.masterSecret,
      ),
      wechatApiV3Ciphertext: nextCipher(
        existing?.wechatApiV3Ciphertext ?? null,
        fields.wechatApiV3Key,
        this.masterSecret,
      ),
    }
    const stored = {
      notifyBase: fields.notifyBase,
      alipayAppId: fields.alipayAppId,
      alipayGateway: fields.alipayGateway,
      wechatAppId: fields.wechatAppId,
      wechatMchId: fields.wechatMchId,
      wechatMchSerial: fields.wechatMchSerial,
      wechatPlatformSerial: fields.wechatPlatformSerial,
      wechatApiBase: fields.wechatApiBase,
      ...secrets,
      updatedAt: new Date(),
    }
    if (!existing) {
      await this.db.insert(paySettings).values({ id: ROW_ID, ...stored })
    } else {
      await this.db.update(paySettings).set(stored).where(eq(paySettings.id, ROW_ID))
    }
    this.built = null
    return this.toPublic(await this.resolve())
  }

  async gateways(): Promise<PayGateways> {
    const now = Date.now()
    if (this.built && now - this.built.at < CACHE_MS) return this.built.gateways
    const fresh = this.built == null
    const gateways = buildPayGateways(await this.resolve(), { log: fresh })
    this.built = { at: now, gateways }
    return gateways
  }

  /** Material the notify handlers need. Plaintext stays on the server. */
  async notifyMaterial(): Promise<{
    alipayPublicKey: string
    wechatPlatformCert: string
    wechatPlatformSerial: string
    wechatApiV3Key: string
  }> {
    const material = await this.resolve()
    return {
      alipayPublicKey: material.alipayPublicKey,
      wechatPlatformCert: material.wechatPlatformCert,
      wechatPlatformSerial: material.wechatPlatformSerial,
      wechatApiV3Key: material.wechatApiV3Key,
    }
  }

  private toPublic(material: PayMaterial): AdminPaySettings {
    const gateways = buildPayGateways(material, { log: false })
    return {
      notifyBase: material.notifyBase,
      pointsPerYuan: POINTS_PER_YUAN,
      alipayAppId: material.alipayAppId,
      alipayGateway: material.alipayGateway,
      alipayPrivateKeyConfigured: Boolean(material.alipayPrivateKey),
      alipayPublicKeyConfigured: Boolean(material.alipayPublicKey),
      alipayReady: gateways.alipay.available,
      wechatAppId: material.wechatAppId,
      wechatMchId: material.wechatMchId,
      wechatMchSerial: material.wechatMchSerial,
      wechatPrivateKeyConfigured: Boolean(material.wechatPrivateKey),
      wechatPlatformSerial: material.wechatPlatformSerial,
      wechatPlatformCertConfigured: Boolean(material.wechatPlatformCert),
      wechatApiV3KeyConfigured: Boolean(material.wechatApiV3Key),
      wechatApiBase: material.wechatApiBase,
      wechatReady: gateways.wechat.available,
    }
  }

  private async resolve(): Promise<PayMaterial> {
    const row = await this.readRow()
    if (!row) return { ...this.envMaterial }
    return {
      notifyBase: row.notifyBase,
      alipayAppId: row.alipayAppId,
      alipayGateway: row.alipayGateway,
      alipayPrivateKey: this.secret(row, 'alipayPrivateCiphertext', this.envMaterial.alipayPrivateKey),
      alipayPublicKey: this.secret(row, 'alipayPublicCiphertext', this.envMaterial.alipayPublicKey),
      wechatAppId: row.wechatAppId,
      wechatMchId: row.wechatMchId,
      wechatMchSerial: row.wechatMchSerial,
      wechatPlatformSerial: row.wechatPlatformSerial,
      wechatApiBase: row.wechatApiBase,
      wechatPrivateKey: this.secret(row, 'wechatPrivateCiphertext', this.envMaterial.wechatPrivateKey),
      wechatPlatformCert: this.secret(
        row,
        'wechatPlatformCiphertext',
        this.envMaterial.wechatPlatformCert,
      ),
      wechatApiV3Key: this.secret(row, 'wechatApiV3Ciphertext', this.envMaterial.wechatApiV3Key),
    }
  }

  private secret(row: PaySettingsRow, column: SecretName, fallback: string): string {
    return decryptSecret(row[column], this.masterSecret) || fallback
  }

  private async readRow(): Promise<PaySettingsRow | null> {
    if (this.rowMissing) return null
    try {
      const rows = await this.db
        .select()
        .from(paySettings)
        .where(eq(paySettings.id, ROW_ID))
        .limit(1)
      return rows[0] ?? null
    } catch (err) {
      if (!isMissingRelation(err)) throw err
      this.rowMissing = true
      console.warn('[pay] pay_settings missing; using environment')
      return null
    }
  }
}

function nextCipher(
  existing: string | null,
  secret: string | undefined,
  masterSecret: string,
): string | null {
  if (secret == null) return existing
  const trimmed = secret.trim()
  if (!trimmed) return existing
  return encryptSecret(trimmed, masterSecret)
}

export function assertPaySettings(input: UpdateAdminPaySettings): {
  notifyBase: string
  alipayAppId: string
  alipayGateway: string
  alipayPrivateKey?: string
  alipayPublicKey?: string
  wechatAppId: string
  wechatMchId: string
  wechatMchSerial: string
  wechatPrivateKey?: string
  wechatPlatformSerial: string
  wechatPlatformCert?: string
  wechatApiV3Key?: string
  wechatApiBase: string
} {
  if (!input || typeof input !== 'object') {
    throw AppError.validation('充值信息不完整')
  }
  return {
    notifyBase: optionalHttps(input.notifyBase, '回调地址'),
    alipayAppId: plainId(input.alipayAppId, 64, '支付宝 AppId'),
    alipayGateway: optionalHttps(input.alipayGateway, '支付宝网关'),
    alipayPrivateKey: optionalSecret(input.alipayPrivateKey, '支付宝应用私钥'),
    alipayPublicKey: optionalSecret(input.alipayPublicKey, '支付宝公钥'),
    wechatAppId: plainId(input.wechatAppId, 64, '微信 AppId'),
    wechatMchId: plainId(input.wechatMchId, 32, '微信商户号'),
    wechatMchSerial: plainId(input.wechatMchSerial, 128, '微信商户证书序列号'),
    wechatPrivateKey: optionalSecret(input.wechatPrivateKey, '微信商户私钥'),
    wechatPlatformSerial: plainId(input.wechatPlatformSerial, 128, '微信平台证书序列号'),
    wechatPlatformCert: optionalSecret(input.wechatPlatformCert, '微信平台证书'),
    wechatApiV3Key: optionalSecret(input.wechatApiV3Key, '微信 APIv3 密钥', (value) => {
      if (Buffer.byteLength(value) !== 32) {
        throw AppError.validation('微信 APIv3 密钥需为 32 位')
      }
    }),
    wechatApiBase: optionalHttps(input.wechatApiBase, '微信支付接口'),
  }
}

function plainId(value: unknown, max: number, label: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (trimmed.length > max || /[\r\n]/.test(trimmed)) {
    throw AppError.validation(`${label}格式不正确`)
  }
  return trimmed
}

function optionalHttps(value: unknown, label: string): string {
  const trimmed = typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''
  if (!trimmed) return ''
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw AppError.validation(`${label}需为 https 地址`)
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/') {
    throw AppError.validation(`${label}需为 https 地址，且只填站点根`)
  }
  if (trimmed.length > 512) throw AppError.validation(`${label}过长`)
  return trimmed
}

function optionalSecret(
  value: unknown,
  label: string,
  check?: (value: string) => void,
): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (trimmed.length > 32_000) throw AppError.validation(`${label}过长`)
  check?.(trimmed)
  return trimmed
}

function isMissingRelation(err: unknown): boolean {
  const seen = new Set<unknown>()
  let current: unknown = err
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    if ('code' in current && (current as { code?: unknown }).code === '42P01') return true
    current = 'cause' in current ? (current as { cause?: unknown }).cause : undefined
  }
  return false
}
