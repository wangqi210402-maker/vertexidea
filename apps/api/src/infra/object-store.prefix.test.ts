import { describe, expect, it } from 'vitest'
import {
  MemoryObjectStore,
  S3ObjectStore,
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
    expect(mem.ownObjectKey(url)).toBeNull()
  })
})

describe('S3ObjectStore.ownObjectKey', () => {
  const custom = new S3ObjectStore({
    endpoint: 'https://oss-cn-chengdu.aliyuncs.com',
    publicEndpoint: 'https://dd.sghl.top',
    region: 'cn-chengdu',
    accessKeyId: 'k',
    secretAccessKey: 's',
    bucket: 'dddidea',
    forcePathStyle: false,
  })

  it('reads the path on the public domain and ignores the query', () => {
    expect(
      custom.ownObjectKey(
        'https://dd.sghl.top/org_a/proj_a/a.jpg?X-Amz-Expires=900&X-Amz-Signature=dead',
      ),
    ).toBe('org_a/proj_a/a.jpg')
  })

  it('rejects another host and a traversal path', () => {
    expect(custom.ownObjectKey('https://evil.example/org_a/proj_a/a.jpg')).toBeNull()
    expect(custom.ownObjectKey('https://dd.sghl.top/org_a/../secret.jpg')).toBeNull()
  })

  it('strips the configured object prefix', () => {
    const prefixed = new S3ObjectStore({
      endpoint: 'https://oss-cn-chengdu.aliyuncs.com',
      publicEndpoint: 'https://dd.sghl.top',
      region: 'cn-chengdu',
      accessKeyId: 'k',
      secretAccessKey: 's',
      bucket: 'dddidea',
      forcePathStyle: false,
      objectPrefix: 'vertexidea/dev',
    })
    expect(
      prefixed.ownObjectKey('https://dd.sghl.top/vertexidea/dev/org_a/a.jpg'),
    ).toBe('org_a/a.jpg')
    expect(prefixed.ownObjectKey('https://dd.sghl.top/org_a/a.jpg')).toBeNull()
  })

  it('reads path-style and virtual-hosted OSS urls', () => {
    const oss = new S3ObjectStore({
      endpoint: 'https://oss-cn-chengdu.aliyuncs.com',
      region: 'cn-chengdu',
      accessKeyId: 'k',
      secretAccessKey: 's',
      bucket: 'dddidea',
      forcePathStyle: true,
    })
    expect(
      oss.ownObjectKey(
        'https://oss-cn-chengdu.aliyuncs.com/dddidea/org_a/a.jpg',
      ),
    ).toBe('org_a/a.jpg')
    expect(
      oss.ownObjectKey('https://dddidea.oss-cn-chengdu.aliyuncs.com/org_a/a.jpg'),
    ).toBe('org_a/a.jpg')
  })
})
