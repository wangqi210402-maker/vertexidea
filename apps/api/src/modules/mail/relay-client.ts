import {
  publicSmtpMessage,
  type OutboundMail,
  type SmtpAuth,
} from './smtp-transport.js'

const RELAY_TIMEOUT_MS = 20_000

export async function postMailRelay(input: {
  url: string
  token: string
  smtp: SmtpAuth
  message: OutboundMail
}): Promise<void> {
  const endpoint = relaySendUrl(input.url)
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${input.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ smtp: input.smtp, message: input.message }),
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    })
  } catch (err) {
    throw new Error(publicSmtpMessage(err, input.smtp.password))
  }
  if (response.ok) return
  const message = await relayErrorMessage(response)
  throw new Error(publicSmtpMessage(new Error(message), input.smtp.password))
}

function relaySendUrl(raw: string): string {
  const url = new URL(raw)
  url.pathname = url.pathname.replace(/\/$/, '') + '/send'
  url.search = ''
  url.hash = ''
  return url.toString()
}

async function relayErrorMessage(response: Response): Promise<string> {
  const text = await response.text()
  try {
    const parsed = JSON.parse(text) as { error?: unknown }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim()
    }
  } catch {
    // Fall through to the status line.
  }
  return `中转发信失败 (${response.status})`
}
