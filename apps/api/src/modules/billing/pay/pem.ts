import { X509Certificate, createPublicKey } from 'node:crypto'

/** Turn a one-line env secret into a PEM block Node can sign with. */
export function readPem(value: string | undefined): string {
  if (!value) return ''
  let text = value.trim()
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim()
  }
  text = text.replace(/\\n/g, '\n')
  return text
}

export function asPem(value: string, kind: 'PRIVATE KEY' | 'PUBLIC KEY' | 'CERTIFICATE'): string {
  const pem = readPem(value)
  if (!pem) return ''
  if (pem.includes('BEGIN')) return pem
  const body = pem.replace(/\s+/g, '')
  const lines = body.match(/.{1,64}/g)?.join('\n') ?? body
  return `-----BEGIN ${kind}-----\n${lines}\n-----END ${kind}-----\n`
}

export function hasMaterial(...parts: string[]): boolean {
  return parts.every((part) => part.trim().length > 0)
}

/**
 * WeChat verifies responses with either a platform certificate or the
 * newer merchant public key. Keep a labeled PEM; otherwise detect which wrap fits.
 */
export function asVerifyMaterial(value: string): string {
  const pem = readPem(value)
  if (!pem) return ''
  if (pem.includes('BEGIN')) return pem
  const body = pem.replace(/\s+/g, '')
  const certificate = wrapPem(body, 'CERTIFICATE')
  try {
    new X509Certificate(certificate)
    return certificate
  } catch {
    const publicKey = wrapPem(body, 'PUBLIC KEY')
    try {
      createPublicKey(publicKey)
      return publicKey
    } catch {
      return certificate
    }
  }
}

function wrapPem(body: string, kind: 'CERTIFICATE' | 'PUBLIC KEY'): string {
  const lines = body.match(/.{1,64}/g)?.join('\n') ?? body
  return `-----BEGIN ${kind}-----\n${lines}\n-----END ${kind}-----\n`
}
