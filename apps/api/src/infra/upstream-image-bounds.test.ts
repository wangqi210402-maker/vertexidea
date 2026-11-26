import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { SEEDANCE25_REF_IMAGE_MAX_EDGE } from '@vertexidea/shared'
import type { ObjectStorePort } from './object-store.js'
import { clampUpstreamReferenceImage } from './upstream-image-bounds.js'

function memoryStore(): ObjectStorePort & {
  files: Map<string, { body: Buffer; contentType: string }>
} {
  const files = new Map<string, { body: Buffer; contentType: string }>()
  return {
    files,
    async ensureBucket() {},
    async probe() {},
    async put({ key, body, contentType }) {
      files.set(key, { body: Buffer.from(body), contentType })
      return { bucket: 'test', key }
    },
    async getObject(key) {
      const hit = files.get(key)
      if (!hit) throw new Error(`missing ${key}`)
      return { body: hit.body, contentType: hit.contentType }
    },
    async getSignedUrl(key) {
      return `https://example.test/${key}?sig=1`
    },
    async presignPut({ key }) {
      return { key, putUrl: `https://example.test/put/${key}`, headers: {} }
    },
  }
}

async function jpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 20, g: 40, b: 60 },
    },
  })
    .jpeg({ quality: 80 })
    .toBuffer()
}

describe('clampUpstreamReferenceImage', () => {
  it('passes through images already within bounds', async () => {
    const objects = memoryStore()
    const key = 'refs/ok.jpg'
    await objects.put({
      key,
      body: await jpeg(1200, 1600),
      contentType: 'image/jpeg',
    })
    const out = await clampUpstreamReferenceImage({
      url: 'https://example.test/refs/ok.jpg',
      label: '@图片1',
      objectKey: key,
      outputKey: 'jobs/j1/seedance-ref-1.jpg',
      objects,
    })
    expect(out.resized).toBe(false)
    expect(out.url).toBe('https://example.test/refs/ok.jpg')
    expect(objects.files.has('jobs/j1/seedance-ref-1.jpg')).toBe(false)
  })

  it('downscales oversize stills proportionally into the job key', async () => {
    const objects = memoryStore()
    const key = 'refs/big.jpg'
    const srcW = 4200
    const srcH = 6200
    await objects.put({
      key,
      body: await jpeg(srcW, srcH),
      contentType: 'image/jpeg',
    })
    const out = await clampUpstreamReferenceImage({
      url: 'https://example.test/refs/big.jpg',
      label: '@图片2',
      objectKey: key,
      outputKey: 'jobs/j1/seedance-ref-2.jpg',
      objects,
      maxEdge: SEEDANCE25_REF_IMAGE_MAX_EDGE,
    })
    expect(out.resized).toBe(true)
    expect(out.url).toContain('jobs/j1/seedance-ref-2.jpg')
    expect(out.width).toBeLessThanOrEqual(SEEDANCE25_REF_IMAGE_MAX_EDGE)
    expect(out.height).toBeLessThanOrEqual(SEEDANCE25_REF_IMAGE_MAX_EDGE)
    expect(Math.max(out.width, out.height)).toBe(SEEDANCE25_REF_IMAGE_MAX_EDGE)
    // Aspect ratio preserved (allow 1px rounding from sharp).
    expect(out.width / out.height).toBeCloseTo(srcW / srcH, 2)
    const written = objects.files.get('jobs/j1/seedance-ref-2.jpg')
    expect(written?.contentType).toBe('image/jpeg')
  })

  it('rejects undersized stills', async () => {
    const objects = memoryStore()
    const key = 'refs/tiny.jpg'
    await objects.put({
      key,
      body: await jpeg(200, 800),
      contentType: 'image/jpeg',
    })
    await expect(
      clampUpstreamReferenceImage({
        url: 'https://example.test/refs/tiny.jpg',
        label: '@图片3',
        objectKey: key,
        outputKey: 'jobs/j1/seedance-ref-3.jpg',
        objects,
      }),
    ).rejects.toThrow(/@图片3.*过小/)
  })

  it('leaves asset:// urls untouched', async () => {
    const objects = memoryStore()
    const out = await clampUpstreamReferenceImage({
      url: 'asset://face-1',
      label: '@图片4',
      outputKey: 'jobs/j1/seedance-ref-4.jpg',
      objects,
    })
    expect(out).toEqual({
      url: 'asset://face-1',
      resized: false,
      width: 0,
      height: 0,
    })
  })
})
