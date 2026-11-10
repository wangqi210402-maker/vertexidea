import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  probeFfprobeDurationSec,
  probeHttpVideoDurationSec,
} from './videogen-duration.js'

function binOk(name: string): boolean {
  const result = spawnSync(name, ['-version'], { windowsHide: true })
  return result.status === 0
}

const mediaTools = binOk('ffmpeg') && binOk('ffprobe')

describe('probeHttpVideoDurationSec', () => {
  it('refuses non-http targets', async () => {
    expect(await probeHttpVideoDurationSec('')).toBeNull()
    expect(await probeHttpVideoDurationSec('file:///C:/secret.mp4')).toBeNull()
    expect(await probeHttpVideoDurationSec('C:\\secret.mp4')).toBeNull()
  })
})

describe('probeFfprobeDurationSec', () => {
  let dir = ''
  let file = ''

  beforeAll(async () => {
    if (!mediaTools) return
    dir = await mkdtemp(join(tmpdir(), 'vi-dur-'))
    file = join(dir, 'clip.mp4')
  })

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it.skipIf(!mediaTools)('reads a generated mp4 length', async () => {
    const made = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=64x64:r=10:d=1.4',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-t',
        '1.4',
        file,
      ],
      { windowsHide: true },
    )
    expect(made.status).toBe(0)
    const seconds = await probeFfprobeDurationSec(file)
    expect(seconds).not.toBeNull()
    expect(seconds!).toBeGreaterThan(1.2)
    expect(seconds!).toBeLessThan(1.7)
  })
})
