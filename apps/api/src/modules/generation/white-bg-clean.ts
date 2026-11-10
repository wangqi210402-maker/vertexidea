import sharp from 'sharp'

const STUDIO = 2048
const MAIN = 800
const STUDIO_FILL = 0.2
const MAIN_FILL = 0.99

export type WhiteBgCleanPair = {
  /** 2048 square, subject about 20% of the canvas. */
  studio: Buffer
  /** 800 square, subject long edge fills the canvas. */
  main: Buffer
  /** True when the mask was skipped to protect a light product. */
  skippedMask: boolean
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** HSV saturation on a 0–255 scale. */
function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === 0) return 0
  return ((max - min) / max) * 255
}

function isSubject(r: number, g: number, b: number): boolean {
  return luminance(r, g, b) < 205 || saturation(r, g, b) > 18
}

/**
 * Brush neutral gray on the background side only.
 * Light products skip the mask: a white shoe and a pale background
 * cannot be separated by luminance without eating the shoe.
 */
function purifyBackground(
  rgb: Uint8Array,
  width: number,
  height: number,
): boolean {
  const count = width * height
  const subject = new Uint8Array(count)
  let darkCount = 0
  for (let i = 0; i < count; i++) {
    const o = i * 3
    const r = rgb[o] ?? 0
    const g = rgb[o + 1] ?? 0
    const b = rgb[o + 2] ?? 0
    if (isSubject(r, g, b)) subject[i] = 1
    if (luminance(r, g, b) < 160) darkCount++
  }
  // A white or pale shoe has almost no dark pixels. Flooding it eats the upper.
  if (darkCount / count < 0.04) return true

  const background = new Uint8Array(count)
  const queue = new Int32Array(count)
  let head = 0
  let tail = 0
  const push = (index: number) => {
    if (subject[index] || background[index]) return
    background[index] = 1
    queue[tail++] = index
  }
  for (let x = 0; x < width; x++) {
    push(x)
    push((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    push(y * width)
    push(y * width + width - 1)
  }
  while (head < tail) {
    const index = queue[head++] ?? 0
    const x = index % width
    const y = (index - x) / width
    if (x > 0) push(index - 1)
    if (x + 1 < width) push(index + 1)
    if (y > 0) push(index - width)
    if (y + 1 < height) push(index + width)
  }

  const dist = new Uint16Array(count)
  dist.fill(65535)
  for (let i = 0; i < count; i++) {
    if (subject[i]) dist[i] = 0
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (x > 0) {
        const left = (dist[i - 1] ?? 65535) + 1
        if (left < (dist[i] ?? 65535)) dist[i] = left
      }
      if (y > 0) {
        const up = (dist[i - width] ?? 65535) + 1
        if (up < (dist[i] ?? 65535)) dist[i] = up
      }
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x
      if (x + 1 < width) {
        const right = (dist[i + 1] ?? 65535) + 1
        if (right < (dist[i] ?? 65535)) dist[i] = right
      }
      if (y + 1 < height) {
        const down = (dist[i + width] ?? 65535) + 1
        if (down < (dist[i] ?? 65535)) dist[i] = down
      }
    }
  }

  for (let i = 0; i < count; i++) {
    if (!background[i] || subject[i]) continue
    const gap = dist[i] ?? 65535
    const o = i * 3
    const r = rgb[o] ?? 0
    const g = rgb[o + 1] ?? 0
    const b = rgb[o + 2] ?? 0
    const nearEdge = gap <= 6
    const almostWhite =
      luminance(r, g, b) > 246 && saturation(r, g, b) < 7
    if (!nearEdge || almostWhite) {
      rgb[o] = 255
      rgb[o + 1] = 255
      rgb[o + 2] = 255
    }
  }
  return false
}

function bodyBox(
  rgb: Uint8Array,
  width: number,
  height: number,
): { left: number; top: number; width: number; height: number; area: number } {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let area = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3
      const lum = luminance(rgb[o] ?? 0, rgb[o + 1] ?? 0, rgb[o + 2] ?? 0)
      if (lum >= 250) continue
      area++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < minX || maxY < minY) {
    return { left: 0, top: 0, width, height, area: width * height }
  }
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    area: Math.max(1, area),
  }
}

async function placeOnWhite(params: {
  raw: Buffer
  width: number
  height: number
  box: { left: number; top: number; width: number; height: number; area: number }
  canvas: number
  mode: 'studio' | 'main'
}): Promise<Buffer> {
  const { box, canvas } = params
  const limit = canvas - 24
  const scale =
    params.mode === 'studio'
      ? Math.min(
          Math.sqrt((STUDIO_FILL * canvas * canvas) / box.area),
          limit / box.width,
          limit / box.height,
        )
      : Math.min(
          (canvas * MAIN_FILL) / Math.max(box.width, box.height),
          limit / box.width,
          limit / box.height,
        )
  const nextW = Math.max(1, Math.round(box.width * scale))
  const nextH = Math.max(1, Math.round(box.height * scale))
  const resized = await sharp(params.raw, {
    raw: { width: params.width, height: params.height, channels: 3 },
  })
    .extract({
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
    })
    .resize(nextW, nextH, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toBuffer()
  return sharp({
    create: {
      width: canvas,
      height: canvas,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite([
      {
        input: resized,
        left: Math.round((canvas - nextW) / 2),
        top: Math.round((canvas - nextH) / 2),
      },
    ])
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

/**
 * Conservative white-background delivery pair.
 * Does not flood-fill light shoes.
 */
export async function cleanWhiteBgPair(input: Buffer): Promise<WhiteBgCleanPair> {
  const decoded = await sharp(input)
    .rotate()
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const width = decoded.info.width
  const height = decoded.info.height
  if (!width || !height || decoded.info.channels !== 3) {
    throw new Error('白底后处理无法读取图片')
  }
  const rgb = new Uint8Array(decoded.data)
  const skippedMask = purifyBackground(rgb, width, height)
  const box = bodyBox(rgb, width, height)
  const raw = Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength)
  const [studio, main] = await Promise.all([
    placeOnWhite({
      raw,
      width,
      height,
      box,
      canvas: STUDIO,
      mode: 'studio',
    }),
    placeOnWhite({
      raw,
      width,
      height,
      box,
      canvas: MAIN,
      mode: 'main',
    }),
  ])
  return { studio, main, skippedMask }
}
