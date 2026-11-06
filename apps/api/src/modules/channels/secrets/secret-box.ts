import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const PREFIX = 'v1:'

function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(`vertexidea:channel:${secret}`).digest()
}

/** Encrypt channel API secrets at rest. Dev uses SESSION_SECRET-derived key. */
export function encryptSecret(plaintext: string, masterSecret: string): string {
  const key = deriveKey(masterSecret)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return (
    PREFIX +
    Buffer.concat([iv, tag, enc]).toString('base64url')
  )
}

export function decryptSecret(
  ciphertext: string | null | undefined,
  masterSecret: string,
): string | null {
  if (!ciphertext) return null
  if (!ciphertext.startsWith(PREFIX)) return null
  const raw = Buffer.from(ciphertext.slice(PREFIX.length), 'base64url')
  if (raw.length < 12 + 16) return null
  const iv = raw.subarray(0, 12)
  const tag = raw.subarray(12, 28)
  const data = raw.subarray(28)
  const key = deriveKey(masterSecret)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  try {
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      'utf8',
    )
  } catch {
    return null
  }
}
