import { describe, expect, it } from 'vitest'
import { loadConfig } from '../../config/env.js'
import { encryptSecret, decryptSecret } from '../channels/secrets/secret-box.js'
import { selectMailDeliver } from './mail-deliver.js'
import {
  nextSecretCiphertext,
  toMailSettingsPublic,
} from './mail-settings-service.js'
import { relayUrlAllowed } from './relay-contract.js'
import {
  publicSmtpMessage,
  sendViaNodemailer,
  sendWithTransport,
} from './smtp-transport.js'

describe('mail settings dto', () => {
  it('never returns the secret', () => {
    const ciphertext = encryptSecret('s3cret', 'master')
    const pub = toMailSettingsPublic({
      id: 'default',
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      username: 'bot@example.com',
      fromAddress: 'bot@example.com',
      secretCiphertext: ciphertext,
      updatedAt: new Date(),
    })
    expect(pub.secretConfigured).toBe(true)
    expect(JSON.stringify(pub)).not.toContain('s3cret')
    expect(JSON.stringify(pub)).not.toContain(ciphertext)
    expect(pub).not.toHaveProperty('secret')
  })

  it('keeps the ciphertext when the secret is blank', () => {
    const existing = encryptSecret('old-secret', 'master')
    expect(nextSecretCiphertext(existing, undefined, 'master')).toBe(existing)
    expect(nextSecretCiphertext(existing, '   ', 'master')).toBe(existing)
    const next = nextSecretCiphertext(existing, 'new-secret', 'master')
    expect(decryptSecret(next, 'master')).toBe('new-secret')
  })
})

describe('smtp transport', () => {
  it('sends the test subject without the secret', async () => {
    const seen: unknown[] = []
    let closed = false
    await sendWithTransport(
      {
        sendMail: async (opts) => {
          seen.push(opts)
        },
        close: () => {
          closed = true
        },
      },
      'from@example.com',
      {
        to: 'to@example.com',
        subject: 'Vertexidea SMTP 测试',
        text: '这是一封 SMTP 配置测试邮件。',
      },
    )
    expect(closed).toBe(true)
    expect(JSON.stringify(seen)).not.toContain('s3cret')
    expect(JSON.stringify(seen)).toContain('Vertexidea SMTP 测试')
  })

  it('strips a secret echoed by the SMTP client', () => {
    expect(publicSmtpMessage(new Error('auth failed s3cret'), 's3cret')).toBe(
      'auth failed',
    )
  })
})

describe('mail deliver mode', () => {
  it('uses this process for direct delivery', () => {
    const config = loadConfig({})
    expect(config.MAIL_DELIVER).toBe('direct')
    expect(selectMailDeliver(config)).toBe(sendViaNodemailer)
  })

  it('rejects relay mode without an address or token', () => {
    expect(() => loadConfig({ MAIL_DELIVER: 'relay' })).toThrow(/MAIL_RELAY_URL/)
  })

  it('rejects a non-local http relay and accepts https', () => {
    expect(relayUrlAllowed('http://203.0.113.5:8787')).toBe(false)
    expect(relayUrlAllowed('http://127.0.0.1:8787')).toBe(true)
    expect(() =>
      loadConfig({
        MAIL_DELIVER: 'relay',
        MAIL_RELAY_URL: 'http://203.0.113.5:8787',
        MAIL_RELAY_TOKEN: '0123456789abcdef',
      }),
    ).toThrow(/https/)
    const config = loadConfig({
      MAIL_DELIVER: 'relay',
      MAIL_RELAY_URL: 'https://mail.example.com',
      MAIL_RELAY_TOKEN: '0123456789abcdef',
    })
    expect(selectMailDeliver(config)).not.toBe(sendViaNodemailer)
  })
})
