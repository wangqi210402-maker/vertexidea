import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { APP_VERSION } from '@vertexidea/shared'
import { readRelease } from './release.js'

const previous = process.env.RELEASE_FILE

afterEach(() => {
  if (previous === undefined) delete process.env.RELEASE_FILE
  else process.env.RELEASE_FILE = previous
})

describe('readRelease', () => {
  it('uses 0.1.0 for both fields when no file is configured', async () => {
    delete process.env.RELEASE_FILE
    await expect(readRelease()).resolves.toEqual({
      version: APP_VERSION,
      release: APP_VERSION,
    })
  })

  it('reads the publish stamp from release.json', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'vi-release-'))
    const file = path.join(dir, 'release.json')
    await writeFile(
      file,
      JSON.stringify({ version: '0.1.0', release: '0.1.0+20261111T0115' }),
    )
    await expect(readRelease(file)).resolves.toEqual({
      version: '0.1.0',
      release: '0.1.0+20261111T0115',
    })
  })

  it('falls back when the file is missing', async () => {
    await expect(readRelease('/no/such/release.json')).resolves.toEqual({
      version: APP_VERSION,
      release: APP_VERSION,
    })
  })
})
