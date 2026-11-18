import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { probeFfprobeDurationSec } from '../modules/generation/videogen-duration.js'
import { encodeTrimWithinLimit } from './video-trim.js'

function binOk(name: string): boolean {
  const result = spawnSync(name, ['-version'], { windowsHide: true })
  return result.status === 0
}

const mediaTools = binOk('ffmpeg') && binOk('ffprobe')

describe('encodeTrimWithinLimit', () => {
  let dir = ''

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it.skipIf(!mediaTools)(
    're-encodes a short window and rejects a probe past the cap',
    async () => {
      dir = await mkdtemp(join(tmpdir(), 'vi-trim-'))
      const source = join(dir, 'source.mp4')
      const cut = join(dir, 'cut.mp4')
      const made = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=64x64:r=10:d=4',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-t',
          '4',
          source,
        ],
        { windowsHide: true },
      )
      expect(made.status).toBe(0)

      const probed = await encodeTrimWithinLimit({
        inputPath: source,
        outputPath: cut,
        startSec: 0.5,
        durationSec: 2,
        minSec: 1,
        maxSec: 2,
      })
      const check = await probeFfprobeDurationSec(cut)
      expect(check).not.toBeNull()
      expect(Math.round(probed)).toBeGreaterThanOrEqual(1)
      expect(Math.round(probed)).toBeLessThanOrEqual(2)

      await expect(
        encodeTrimWithinLimit({
          inputPath: source,
          outputPath: join(dir, 'over.mp4'),
          startSec: 0,
          durationSec: 4,
          minSec: 1,
          maxSec: 0,
        }),
      ).rejects.toThrow(/超过上限/)
    },
  )
})
