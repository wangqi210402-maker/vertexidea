import { describe, expect, it } from 'vitest'
import {
  MemoryObjectStore,
  isCustomPublicEndpoint,
  isRemoteObjectEndpoint,
  isTosEndpoint,
} from './object-store.js'

describe('object-store TOS helpers', () => {
  it('detects volces TOS endpoints', () => {
    expect(isTosEndpoint('https://tos-s3-cn-beijing.volces.com')).toBe(true)
    expect(isTosEndpoint('http://127.0.0.1:9000')).toBe(false)
  })

  it('treats a bound custom domain as the bucket host', () => {
    expect(isCustomPublicEndpoint('https://dd.sghl.top')).toBe(true)
    expect(isCustomPublicEndpoint('https://oss-cn-chengdu.aliyuncs.com')).toBe(
      false,
    )
    expect(isCustomPublicEndpoint('http://127.0.0.1:9000')).toBe(false)
  })

  it('treats Aliyun OSS as remote object storage', () => {
    expect(isRemoteObjectEndpoint('https://oss-cn-chengdu.aliyuncs.com')).toBe(
      true,
    )
    expect(isRemoteObjectEndpoint('https://tos-s3-cn-beijing.volces.com')).toBe(
      true,
    )
    expect(isRemoteObjectEndpoint('http://127.0.0.1:9000')).toBe(false)
  })

  it('MemoryObjectStore presignPut returns same-origin proxy URL', async () => {
    const mem = new MemoryObjectStore('t')
    const r = await mem.presignPut({
      key: 'org/proj/assets/x.jpg',
      contentType: 'image/jpeg',
    })
    expect(r.key).toBe('org/proj/assets/x.jpg')
    expect(r.putUrl).toContain('/api/v0/uploads/put?key=')
    expect(r.headers['Content-Type']).toBe('image/jpeg')
  })

  it('MemoryObjectStore put + signed GET yields data URL (local only)', async () => {
    const mem = new MemoryObjectStore('t')
    await mem.put({
      key: 'a/b.png',
      body: Buffer.from([1, 2, 3]),
      contentType: 'image/png',
    })
    const url = await mem.getSignedUrl('a/b.png')
    expect(url.startsWith('data:image/png;base64,')).toBe(true)
  })
})
