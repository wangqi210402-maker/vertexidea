import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { postMailRelay } from '../modules/mail/relay-client.js'
import type { SmtpAuth } from '../modules/mail/smtp-transport.js'
import { createRelayServer } from './server.js'

const TOKEN = '0123456789abcdef'

const smtp: SmtpAuth = {
  host: 'smtp.example.com',
  port: 465,
  secure: true,
  username: 'bot@example.com',
  password: 's3cret-password',
  fromAddress: 'bot@example.com',
}

async function listen(token = TOKEN) {
  const seen: SmtpAuth[] = []
  const server = createRelayServer({
    token,
    deliver: async (config) => {
      seen.push(config)
      if (config.password === 'explode') {
        throw new Error(`auth failed ${config.password}`)
      }
    },
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const { port } = server.address() as AddressInfo
  return {
    seen,
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      }),
  }
}

describe('mail relay', () => {
  it('rejects a missing or wrong token', async () => {
    const relay = await listen()
    try {
      const missing = await fetch(`${relay.origin}/send`, { method: 'POST' })
      expect(missing.status).toBe(401)
      const wrong = await fetch(`${relay.origin}/send`, {
        method: 'POST',
        headers: { authorization: 'Bearer not-the-token' },
      })
      expect(wrong.status).toBe(401)
      expect(relay.seen).toHaveLength(0)
    } finally {
      await relay.close()
    }
  })

  it('hands the posted config to SMTP and hides the password', async () => {
    const relay = await listen()
    try {
      await postMailRelay({
        url: relay.origin,
        token: TOKEN,
        smtp,
        message: {
          to: 'to@example.com',
          subject: 'code',
          text: '123456',
        },
      })
      expect(relay.seen).toEqual([smtp])

      const failed = await fetch(`${relay.origin}/send`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          smtp: { ...smtp, password: 'explode' },
          message: { to: 'to@example.com', subject: 'x', text: 'y' },
        }),
      })
      expect(failed.status).toBe(502)
      const body = await failed.text()
      expect(body).not.toContain('explode')
      expect(body).toContain('auth failed')
    } finally {
      await relay.close()
    }
  })
})
