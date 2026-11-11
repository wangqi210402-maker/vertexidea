import { createHash, timingSafeEqual } from 'node:crypto'
import type { OutboundMail, SmtpAuth } from './smtp-transport.js'

export const RELAY_BODY_MAX_BYTES = 32 * 1024

export type RelaySendBody = {
  smtp: SmtpAuth
  message: OutboundMail
}

/** Compare secrets without leaking which bytes differed. */
export function tokensEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left).digest()
  const b = createHash('sha256').update(right).digest()
  return timingSafeEqual(a, b)
}

/** Non-loopback relay URLs must be HTTPS so the SMTP password is not on the wire. */
export function relayUrlAllowed(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol === 'https:') return true
  if (url.protocol !== 'http:') return false
  return (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1'
  )
}

export function parseRelaySendBody(value: unknown): RelaySendBody {
  if (!value || typeof value !== 'object') {
    throw new Error('请求体不正确')
  }
  const body = value as { smtp?: unknown; message?: unknown }
  return {
    smtp: parseSmtp(body.smtp),
    message: parseMessage(body.message),
  }
}

function parseSmtp(value: unknown): SmtpAuth {
  if (!value || typeof value !== 'object') throw new Error('SMTP 配置不正确')
  const smtp = value as Record<string, unknown>
  const host = requiredText(smtp.host, 'SMTP 服务器')
  const username = requiredText(smtp.username, 'SMTP 账户')
  const password = requiredText(smtp.password, 'SMTP 密钥')
  const fromAddress = requiredText(smtp.fromAddress, '发件人')
  const port = Number(smtp.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP 端口不正确')
  }
  if (typeof smtp.secure !== 'boolean') throw new Error('SMTP 加密方式不正确')
  return { host, port, secure: smtp.secure, username, password, fromAddress }
}

function parseMessage(value: unknown): OutboundMail {
  if (!value || typeof value !== 'object') throw new Error('邮件正文不正确')
  const message = value as Record<string, unknown>
  return {
    to: requiredText(message.to, '收件人'),
    subject: requiredText(message.subject, '主题'),
    text: requiredText(message.text, '正文'),
  }
}

function requiredText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label}不正确`)
  }
  return value.trim()
}
