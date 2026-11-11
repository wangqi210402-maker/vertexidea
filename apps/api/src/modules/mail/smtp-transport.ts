import nodemailer from 'nodemailer'

export type SmtpAuth = {
  host: string
  port: number
  secure: boolean
  username: string
  password: string
  fromAddress: string
}

export type OutboundMail = {
  to: string
  subject: string
  text: string
}

export type MailTransport = {
  sendMail: (opts: {
    from: string
    to: string
    subject: string
    text: string
  }) => Promise<unknown>
  close: () => void
}

/** Strip the SMTP password if a library error echoes it. */
export function publicSmtpMessage(err: unknown, secret: string): string {
  const raw = err instanceof Error ? err.message : 'SMTP 发送失败'
  const cleaned = secret ? raw.split(secret).join('') : raw
  const text = cleaned.replace(/\s+/g, ' ').trim()
  return text.slice(0, 240) || 'SMTP 发送失败'
}

export async function sendWithTransport(
  transport: MailTransport,
  from: string,
  message: OutboundMail,
): Promise<void> {
  try {
    await transport.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    })
  } finally {
    transport.close()
  }
}

export async function sendViaNodemailer(
  config: SmtpAuth,
  message: OutboundMail,
): Promise<void> {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.username,
      pass: config.password,
    },
    ...(config.secure ? {} : { requireTLS: true as const }),
  })
  try {
    await sendWithTransport(transport, config.fromAddress, message)
  } catch (err) {
    throw new Error(publicSmtpMessage(err, config.password))
  }
}
