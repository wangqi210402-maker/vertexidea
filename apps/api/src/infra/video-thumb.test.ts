import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ObjectStorePort } from './object-store.js'
import {
  ensureVideoPosterThumb,
  resolveVideoPosterThumb,
} from './video-thumb.js'

function binOk(name: string): boolean {
  const result = spawnSync(name, ['-version'], { windowsHide: true })
  return result.status === 0
}

const mediaTools = binOk('ffmpeg') && binOk('ffprobe')

function memoryStore(): ObjectStorePort & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>()
  return {
    files,
    async ensureBucket() {},
    async probe() {},
    async put(input) {
      files.set(input.key, Buffer.from(input.body))
      return { bucket: 'test', key: input.key }
    },
    async getObject(key) {
      const body = files.get(key)
      if (!body) throw new Error(`missing ${key}`)
      return { body }
    },
    async getSignedUrl(key) {
      return `https://example.test/${encodeURIComponent(key)}`
    },
  }
}

describe('resolveVideoPosterThumb', () => {
  it('keeps a distinct claimed thumb and rejects original as fake', async () => {
    const store = memoryStore()
    const claimed = await resolveVideoPosterThumb(
      store,
      'org/a.mp4',
      'org/a.thumb.webp',
    )
    expect(claimed).toBe('org/a.thumb.webp')
    expect(
      await resolveVideoPosterThumb(store, 'org/a.mp4', 'org/a.mp4'),
    ).toBeNull()
  })

  it('skips non-video keys', async () => {
    const store = memoryStore()
    expect(await ensureVideoPosterThumb(store, 'org/a.jpg')).toBeNull()
    expect(await ensureVideoPosterThumb(store, 'org/a.thumb.webp')).toBeNull()
  })
})

describe('ensureVideoPosterThumb', () => {
  let dir = ''
  let clip = ''

  beforeAll(async () => {
    if (!mediaTools) return
    dir = await mkdtemp(join(tmpdir(), 'vi-poster-test-'))
    clip = join(dir, 'clip.mp4')
    const made = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=blue:s=128x128:r=10:d=1',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-t',
        '1',
        clip,
      ],
      { windowsHide: true },
    )
    if (made.status !== 0) {
      throw new Error('ffmpeg fixture failed')
    }
  })

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it.skipIf(!mediaTools)('writes a webp poster sibling', async () => {
    const { readFile } = await import('node:fs/promises')
    const store = memoryStore()
    const key = 'org/demo/jobs/job_x/out_y.mp4'
    store.files.set(key, await readFile(clip))
    const thumb = await ensureVideoPosterThumb(store, key)
    expect(thumb).toBe('org/demo/jobs/job_x/out_y.thumb.webp')
    const body = store.files.get(thumb!)
    expect(body).toBeTruthy()
    expect(body!.byteLength).toBeGreaterThan(32)
  })
})
