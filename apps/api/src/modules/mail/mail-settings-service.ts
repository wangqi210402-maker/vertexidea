import { eq } from 'drizzle-orm'
import type { AdminMailSettings, UpdateAdminMailSettings } from '@vertexidea/shared'
import { mailSettings, type MailSettingsRow } from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'
import {
  decryptSecret,
  encryptSecret,
} from '../channels/secrets/secret-box.js'
import { isPlausibleEmail } from './email.js'
import {
  sendViaNodemailer,
  type OutboundMail,
  type SmtpAuth,
} from './smtp-transport.js'

const ROW_ID = 'default'

const EMPTY: AdminMailSettings = {
  host: '',
  port: 465,
  secure: true,
  username: '',
  fromAddress: '',
  secretConfigured: false,
}

export function toMailSettingsPublic(
  row: MailSettingsRow | null,
): AdminMailSettings {
  if (!row) return { ...EMPTY }
  return {
    host: row.host,
    port: row.port,
    secure: row.secure,
    username: row.username,
    fromAddress: row.fromAddress,
    secretConfigured: Boolean(row.secretCiphertext),
  }
}

/** Omit or blank secret keeps the existing ciphertext. */
export function nextSecretCiphertext(
  existing: string | null,
  secret: string | undefined,
  masterSecret: string,
): string | null {
  if (secret == null) return existing
  const trimmed = secret.trim()
  if (!trimmed) return existing
  return encryptSecret(trimmed, masterSecret)
}

function assertSettings(input: UpdateAdminMailSettings): {
  host: string
  port: number
  secure: boolean
  username: string
  fromAddress: string
} {
  const host = input.host?.trim() ?? ''
  const username = input.username?.trim() ?? ''
  const fromAddress = input.fromAddress?.trim() ?? ''
  const port = Number(input.port)
  if (!host || host.length > 255) throw AppError.validation('请填写 SMTP 服务器')
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw AppError.validation('端口需为 1–65535 的整数')
  }
  if (typeof input.secure !== 'boolean') {
    throw AppError.validation('请选择加密方式')
  }
  if (!username || username.length > 320) {
    throw AppError.validation('请填写 SMTP 账户')
  }
  if (!isPlausibleEmail(fromAddress)) {
    throw AppError.validation('发件人需为邮箱地址')
  }
  return { host, port, secure: input.secure, username, fromAddress }
}

export class MailSettingsService {
  constructor(
    private readonly db: Db,
    private readonly masterSecret: string,
    private readonly deliver: (
      config: SmtpAuth,
      message: OutboundMail,
    ) => Promise<void> = sendViaNodemailer,
  ) {}

  async getPublic(): Promise<AdminMailSettings> {
    const row = await this.readRow()
    return toMailSettingsPublic(row)
  }

  async update(input: UpdateAdminMailSettings): Promise<AdminMailSettings> {
    const fields = assertSettings(input)
    const existing = await this.readRow()
    const secretCiphertext = nextSecretCiphertext(
      existing?.secretCiphertext ?? null,
      input.secret,
      this.masterSecret,
    )
    const now = new Date()
    if (!existing) {
      await this.db.insert(mailSettings).values({
        id: ROW_ID,
        ...fields,
        secretCiphertext,
        updatedAt: now,
      })
    } else {
      await this.db
        .update(mailSettings)
        .set({
          ...fields,
          secretCiphertext,
          updatedAt: now,
        })
        .where(eq(mailSettings.id, ROW_ID))
    }
    return {
      ...fields,
      secretConfigured: Boolean(secretCiphertext),
    }
  }

  async sendVerification(to: string, code: string): Promise<void> {
    const runtime = await this.resolveRuntime()
    if (!runtime) throw AppError.internal('邮件服务暂不可用')
    try {
      await this.deliver(runtime, {
        to,
        subject: 'Vertexidea 验证码',
        text: `你的验证码是 ${code}，10 分钟内有效。如非本人操作请忽略。`,
      })
    } catch {
      throw AppError.internal('邮件服务暂不可用')
    }
  }

  async sendTest(to: string): Promise<void> {
    if (!isPlausibleEmail(to.trim().toLowerCase())) {
      throw AppError.validation('收件人需为邮箱地址')
    }
    const runtime = await this.resolveRuntime()
    if (!runtime) throw AppError.validation('请先保存完整的 SMTP 配置和密钥')
    try {
      await this.deliver(runtime, {
        to: to.trim(),
        subject: 'Vertexidea SMTP 测试',
        text: '这是一封 SMTP 配置测试邮件。',
      })
    } catch (err) {
      throw AppError.validation(
        err instanceof Error ? err.message : 'SMTP 发送失败',
      )
    }
  }

  private async resolveRuntime(): Promise<SmtpAuth | null> {
    const row = await this.readRow()
    if (!row) return null
    const password = decryptSecret(row.secretCiphertext, this.masterSecret)
    if (
      !row.host.trim() ||
      !row.username.trim() ||
      !row.fromAddress.trim() ||
      !password
    ) {
      return null
    }
    return {
      host: row.host.trim(),
      port: row.port,
      secure: row.secure,
      username: row.username.trim(),
      password,
      fromAddress: row.fromAddress.trim(),
    }
  }

  private async readRow(): Promise<MailSettingsRow | null> {
    const [row] = await this.db
      .select()
      .from(mailSettings)
      .where(eq(mailSettings.id, ROW_ID))
      .limit(1)
    return row ?? null
  }
}
