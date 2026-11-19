import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { createInboundClient } from './inbound.js'
import { createOutboundClient } from './outbound.js'

function listen(
  handler: http.RequestListener,
): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer(handler)
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      resolve({ server, origin: `http://127.0.0.1:${port}` })
    })
  })
}

describe('InboundClient', () => {
  it('decodes a data URI without a proxy', async () => {
    const bytes = await createInboundClient(null).download(
      'data:image/png;base64,aGVsbG8=',
    )
    expect(bytes.mimeType).toBe('image/png')
    expect(bytes.body.toString('utf8')).toBe('hello')
  })

  it('downloads a result file directly', async () => {
    const payload = Buffer.from('result-bytes')
    const { server, origin } = await listen((_req, res) => {
      res.writeHead(200, { 'content-type': 'image/jpeg' })
      res.end(payload)
    })
    try {
      const bytes = await createInboundClient(null).download(`${origin}/still.jpg`)
      expect(bytes.mimeType).toBe('image/jpeg')
      expect(bytes.body.equals(payload)).toBe(true)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      })
    }
  })
})

describe('egress clients', () => {
  it('does not treat an outbound client as an inbound client', () => {
    const outbound = createOutboundClient(null)
    const inbound = createInboundClient(null)
    expect(outbound).toBeInstanceOf(createOutboundClient(null).constructor)
    expect(inbound).not.toBeInstanceOf(outbound.constructor)
    expect('download' in outbound).toBe(false)
    expect('fetch' in inbound).toBe(false)
  })
})
