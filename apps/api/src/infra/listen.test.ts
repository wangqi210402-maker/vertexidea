import { createServer as createHttpServer } from 'node:http'
import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'
import { resolveListenTarget, SD_LISTEN_FDS_START } from './listen.js'
import { finishClose } from './shutdown.js'

describe('resolveListenTarget', () => {
  const fallback = { host: '127.0.0.1', port: 3001 }

  it('binds host and port when systemd did not pass a socket', () => {
    expect(resolveListenTarget({}, 10, fallback)).toEqual(fallback)
    expect(resolveListenTarget({ LISTEN_FDS: '0' }, 10, fallback)).toEqual(
      fallback,
    )
  })

  it('uses the inherited fd and does not set port', () => {
    const target = resolveListenTarget(
      { LISTEN_FDS: '1', LISTEN_PID: '42' },
      42,
      fallback,
    )
    expect(target).toEqual({ fd: SD_LISTEN_FDS_START, host: '127.0.0.1' })
    expect(target).not.toHaveProperty('port')
  })

  it('refuses a socket fd that belongs to another process', () => {
    expect(() =>
      resolveListenTarget({ LISTEN_FDS: '1', LISTEN_PID: '1' }, 42, fallback),
    ).toThrow(/LISTEN_PID/)
  })
})

describe('finishClose', () => {
  it('unblocks server.close while a client is still holding the socket', async () => {
    const server = createHttpServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(': open\n\n')
    })
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const client = connect(port, '127.0.0.1')
    client.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n')
    await new Promise<void>((resolve, reject) => {
      client.on('error', reject)
      client.once('data', () => resolve())
    })

    const closing = new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
    const started = Date.now()
    await finishClose(server, closing, 50)
    expect(Date.now() - started).toBeLessThan(1_000)
    client.destroy()
  })
})
