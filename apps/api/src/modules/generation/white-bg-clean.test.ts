import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { cleanWhiteBgPair } from './white-bg-clean.js'

async function solid(
  width: number,
  height: number,
  color: { r: number; g: number; b: number },
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .png()
    .toBuffer()
}

async function cornerMean(jpeg: Buffer): Promise<number> {
  const { data, info } = await sharp(jpeg)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const w = info.width
  const sample = 8
  let sum = 0
  let n = 0
  for (let y = 0; y < sample; y++) {
    for (let x = 0; x < sample; x++) {
      const o = (y * w + x) * info.channels
      sum += data[o] ?? 0
      n++
    }
  }
  return sum / n
}

async function centerMean(jpeg: Buffer): Promise<number> {
  const { data, info } = await sharp(jpeg)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height
  const cx = Math.floor(w / 2)
  const cy = Math.floor(h / 2)
  let sum = 0
  let n = 0
  for (let y = cy - 4; y < cy + 4; y++) {
    for (let x = cx - 4; x < cx + 4; x++) {
      const o = (y * w + x) * info.channels
      sum += data[o] ?? 0
      n++
    }
  }
  return sum / n
}

describe('cleanWhiteBgPair', () => {
  it('whitens a gray field around a dark shoe and emits both sizes', async () => {
    const shoe = await solid(24, 16, { r: 20, g: 18, b: 16 })
    const source = await sharp({
      create: {
        width: 80,
        height: 80,
        channels: 3,
        background: { r: 228, g: 228, b: 228 },
      },
    })
      .composite([{ input: shoe, left: 28, top: 32 }])
      .jpeg()
      .toBuffer()

    const pair = await cleanWhiteBgPair(source)
    expect(pair.skippedMask).toBe(false)
    const studio = await sharp(pair.studio).metadata()
    const main = await sharp(pair.main).metadata()
    expect(studio.width).toBe(2048)
    expect(studio.height).toBe(2048)
    expect(main.width).toBe(800)
    expect(main.height).toBe(800)
    expect(await cornerMean(pair.studio)).toBeGreaterThan(250)
    expect(await centerMean(pair.main)).toBeLessThan(80)
  })

  it('does not punch a white shoe out of a pale background', async () => {
    const shoe = await solid(28, 18, { r: 248, g: 248, b: 246 })
    const source = await sharp({
      create: {
        width: 80,
        height: 80,
        channels: 3,
        background: { r: 244, g: 244, b: 244 },
      },
    })
      .composite([{ input: shoe, left: 26, top: 31 }])
      .jpeg()
      .toBuffer()

    const pair = await cleanWhiteBgPair(source)
    expect(pair.skippedMask).toBe(true)
    expect(await centerMean(pair.studio)).toBeGreaterThan(230)
  })
})
