import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import {
  parseRelaySendBody,
  RELAY_BODY_MAX_BYTES,
  tokensEqual,
} from '../modules/mail/relay-contract.js'
import {
  publicSmtpMessage,
  type OutboundMail,
  type SmtpAuth,
} from '../modules/mail/smtp-transport.js'

export type RelayDeliver = (
  config: SmtpAuth,
  message: OutboundMail,
) => Promise<void>

export function createRelayServer(opts: {
  token: string
  deliver: RelayDeliver
}) {
  return createServer((req, res) => {
    void handle(req, res, opts).catch(() => {
      if (!res.headersSent) {
        sendJson(req, res, 500, { error: 'SMTP 发送失败' })
      }
    })
  })
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  opts: { token: string; deliver: RelayDeliver },
): Promise<void> {
  const path = (req.url ?? '').split('?')[0]
  if (req.method === 'GET' && path === '/health') {
    sendJson(req, res, 200, { ok: true })
    return
  }
  if (req.method !== 'POST' || path !== '/send') {
    sendJson(req, res, 404, { error: 'not found' })
    return
  }
  const header = req.headers.authorization
  const presented = header?.startsWith('Bearer ')
    ? header.slice('Bearer '.length).trim()
    : ''
  if (!presented || !tokensEqual(presented, opts.token)) {
    sendJson(req, res, 401, { error: 'unauthorized' })
    return
  }
  let raw: string
  try {
    raw = await readBody(req, RELAY_BODY_MAX_BYTES)
  } catch {
    sendJson(req, res, 413, { error: '请求体过大' })
    return
  }
  let parsed: ReturnType<typeof parseRelaySendBody>
  try {
    parsed = parseRelaySendBody(JSON.parse(raw) as unknown)
  } catch (err) {
    sendJson(req, res, 400, {
      error: err instanceof Error ? err.message : '请求体不正确',
    })
    return
  }
  try {
    await opts.deliver(parsed.smtp, parsed.message)
  } catch (err) {
    sendJson(req, res, 502, {
      error: publicSmtpMessage(err, parsed.smtp.password),
    })
    return
  }
  sendJson(req, res, 200, { ok: true })
}

function readBody(req: IncomingMessage, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > max) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  body: { ok?: true; error?: string },
): void {
  const path = (req.url ?? '').split('?')[0]
  console.info(`[mail-relay] ${req.method ?? '-'} ${path} ${status}`)
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}
