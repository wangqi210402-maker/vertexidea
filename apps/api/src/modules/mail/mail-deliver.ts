import type { AppConfig } from '../../config/env.js'
import { postMailRelay } from './relay-client.js'
import {
  sendViaNodemailer,
  type OutboundMail,
  type SmtpAuth,
} from './smtp-transport.js'

export type MailDeliver = (
  config: SmtpAuth,
  message: OutboundMail,
) => Promise<void>

/** Pick the process that opens the SMTP connection. */
export function selectMailDeliver(config: AppConfig): MailDeliver {
  if (config.MAIL_DELIVER === 'direct') return sendViaNodemailer
  const url = config.MAIL_RELAY_URL?.trim()
  const token = config.MAIL_RELAY_TOKEN
  if (!url || !token) {
    throw new Error(
      'MAIL_RELAY_URL and MAIL_RELAY_TOKEN are required when MAIL_DELIVER=relay',
    )
  }
  return (smtp, message) => postMailRelay({ url, token, smtp, message })
}
