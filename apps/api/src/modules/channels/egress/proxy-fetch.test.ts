import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { fetch as undiciFetch, ProxyAgent } from 'undici'
import { afterEach, describe, expect, it } from 'vitest'
import {
  closeSharedProxyAgents,
  fetchViaProxy,
  getSharedProxyAgent,
  mapProxyBodyError,
} from './proxy-fetch.js'

async function listen(
  handler: http.RequestListener,
): Promise<{ server: http.Server; origin: string }> {
  const server = http.createServer(handler)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const { port } = server.address() as AddressInfo
  return { server, origin: `http://127.0.0.1:${port}` }
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()))
  })
}

/** Minimal HTTP forward proxy (absolute-form requests) for ProxyAgent tests. */
function createForwardProxy(): http.Server {
  return http.createServer((clientReq, clientRes) => {
    const target = new URL(clientReq.url ?? '/', 'http://invalid')
    const upstream = http.request(
      {
        hostname: target.hostname,
        port: target.port || 80,
        path: target.pathname + target.search,
        method: clientReq.method,
        headers: { ...clientReq.headers, host: target.host },
      },
      (upRes) => {
        clientRes.writeHead(upRes.statusCode ?? 502, upRes.headers)
        upRes.pipe(clientRes)
      },
    )
    upstream.on('error', () => {
      clientRes.writeHead(502)
      clientRes.end('bad gateway')
    })
    clientReq.pipe(upstream)
  })
}

afterEach(async () => {
  await closeSharedProxyAgents()
})

describe('undici agent.close vs body read', () => {
  it(
    'close-in-finally before consumer reads body yields TypeError terminated',
    async () => {
      const { server: originServer, origin } = await listen((_req, res) => {
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': '65536',
        })
        res.write(Buffer.alloc(1, 7))
        setTimeout(() => {
          res.end(Buffer.alloc(65535, 8))
        }, 120)
      })
      const proxy = createForwardProxy()
      await new Promise<void>((resolve) => {
        proxy.listen(0, '127.0.0.1', () => resolve())
      })
      const proxyUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`

      /** Mirrors the pre-fix fetchViaProxy try/finally close-per-request. */
      async function buggyFetchViaProxy(url: string): Promise<Response> {
        const agent = new ProxyAgent(proxyUrl)
        try {
          return (await undiciFetch(url, {
            dispatcher: agent,
          })) as unknown as Response
        } finally {
          await agent.close().catch(() => undefined)
        }
      }

      try {
        const res = await buggyFetchViaProxy(`${origin}/blob`)
        await expect(res.arrayBuffer()).rejects.toSatisfy(
          (err: unknown) =>
            err instanceof TypeError && /terminated/i.test(err.message),
        )
      } finally {
        await closeServer(originServer)
        await closeServer(proxy)
      }
    },
    15_000,
  )
})

describe('fetchViaProxy shared ProxyAgent pool', () => {
  it('reuses one ProxyAgent per proxy URL', () => {
    const a = getSharedProxyAgent('http://127.0.0.1:18080')
    const b = getSharedProxyAgent('http://127.0.0.1:18080')
    const c = getSharedProxyAgent('http://127.0.0.1:18081')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toBeInstanceOf(ProxyAgent)
  })

  it('keeps response body readable after headers (no close-per-request)', async () => {
    const payload = Buffer.alloc(48_000, 9)
    const { server: originServer, origin } = await listen((_req, res) => {
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': String(payload.length),
      })
      res.write(payload.subarray(0, 1))
      setTimeout(() => res.end(payload.subarray(1)), 60)
    })
    const proxy = createForwardProxy()
    await new Promise<void>((resolve) => {
      proxy.listen(0, '127.0.0.1', () => resolve())
    })
    const proxyPort = (proxy.address() as AddressInfo).port
    const proxyUrl = `http://127.0.0.1:${proxyPort}`

    try {
      const res = await fetchViaProxy(`${origin}/img`, { method: 'GET' }, proxyUrl)
      expect(res.ok).toBe(true)
      // Body read happens AFTER fetchViaProxy returns — this is the race the
      // old try/finally agent.close() lost.
      const ab = await res.arrayBuffer()
      expect(Buffer.from(ab).equals(payload)).toBe(true)

      // Same agent still usable for a follow-up request (poll + download).
      const res2 = await fetchViaProxy(`${origin}/img`, { method: 'GET' }, proxyUrl)
      expect((await res2.arrayBuffer()).byteLength).toBe(payload.length)
    } finally {
      await closeServer(originServer)
      await closeServer(proxy)
    }
  })
})

describe('mapProxyBodyError', () => {
  it('rewrites undici terminated TypeError', () => {
    const err = mapProxyBodyError(new TypeError('terminated'), '下载上游媒体失败')
    expect(err.message).toContain('下载上游媒体失败')
    expect(err.message).toContain('terminated')
  })
})
