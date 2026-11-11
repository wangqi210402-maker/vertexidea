import { describe, expect, it } from 'vitest'
import { encryptSecret, decryptSecret } from '../channels/secrets/secret-box.js'
import {
  nextSecretCiphertext,
  toMailSettingsPublic,
} from './mail-settings-service.js'
import {
  publicSmtpMessage,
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
