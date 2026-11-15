import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import {
  isMp4Faststart,
  looksLikeMp4,
  maybeRewriteMp4Faststart,
  mp4AtomTagOrder,
  rewriteMp4Faststart,
} from './video-progressive.js'

function binOk(name: string): boolean {
  const result = spawnSync(name, ['-version'], { windowsHide: true })
  return result.status === 0
}

const hasFfmpeg = binOk('ffmpeg')

/** Build a tiny MP4 via ffmpeg (default mux → moov typically after mdat). */
async function makeTrailerMoovMp4(): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'vi-fs-fix-'))
  try {
    const outPath = join(dir, 'trailer.mp4')
    const result = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=64x64:d=0.2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        outPath,
      ],
      { windowsHide: true, encoding: 'utf8' },
    )
    if (result.status !== 0) {
      throw new Error(`ffmpeg fixture failed: ${result.stderr}`)
    }
    return await readFile(outPath)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

describe('looksLikeMp4', () => {
  it('rejects empty / non-mp4', () => {
    expect(looksLikeMp4(Buffer.alloc(0))).toBe(false)
    expect(looksLikeMp4(Buffer.from('not-mp4'))).toBe(false)
  })
})

describe('rewriteMp4Faststart', () => {
  it('passes through non-mp4 unchanged', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    expect(await rewriteMp4Faststart(png)).toBe(png)
  })

  it('passes through when mime is not video', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    expect(await maybeRewriteMp4Faststart(png, 'image/png')).toBe(png)
  })

  it.skipIf(!hasFfmpeg)(
    'places moov before mdat for progressive play',
    async () => {
      const raw = await makeTrailerMoovMp4()
      expect(looksLikeMp4(raw)).toBe(true)

      const rewritten = await rewriteMp4Faststart(raw)
      expect(looksLikeMp4(rewritten)).toBe(true)
      expect(isMp4Faststart(rewritten)).toBe(true)
      const order = mp4AtomTagOrder(rewritten)
      expect(order.indexOf('moov')).toBeLessThan(order.indexOf('mdat'))
    },
  )
})
