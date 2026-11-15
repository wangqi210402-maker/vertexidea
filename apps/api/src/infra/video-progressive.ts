import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

const FFMPEG_TIMEOUT_MS = 120_000
const FTYP = Buffer.from('ftyp')
const MOOV = Buffer.from('moov')
const MDAT = Buffer.from('mdat')

function runFfmpeg(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(ok)
    }

    const child = spawn('ffmpeg', args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    timer = setTimeout(() => {
      child.kill()
      finish(false)
    }, FFMPEG_TIMEOUT_MS)
    child.on('error', () => finish(false))
    child.on('close', (code) => finish(code === 0))
  })
}

/** True when buffer looks like an ISO BMFF / MP4 (ftyp box). */
export function looksLikeMp4(body: Buffer): boolean {
  if (body.length < 12) return false
  // Box size (4) + 'ftyp' (4); sometimes ftyp starts at 4.
  return body.subarray(4, 8).equals(FTYP)
}

/**
 * Relative order of top-level `moov` / `mdat` type tags in the file.
 * Used by tests to assert faststart layout. Not a full box parser.
 */
export function mp4AtomTagOrder(body: Buffer): string[] {
  const tags: string[] = []
  let offset = 0
  while (offset + 8 <= body.length) {
    const size = body.readUInt32BE(offset)
    const type = body.subarray(offset + 4, offset + 8).toString('ascii')
    if (type === 'moov' || type === 'mdat') tags.push(type)
    if (size < 8) break
    // 1 = 64-bit extended size
    if (size === 1) {
      if (offset + 16 > body.length) break
      const large = Number(body.readBigUInt64BE(offset + 8))
      if (!Number.isFinite(large) || large < 16) break
      offset += large
      continue
    }
    // 0 = extends to EOF
    if (size === 0) break
    offset += size
  }
  return tags
}

export function isMp4Faststart(body: Buffer): boolean {
  const order = mp4AtomTagOrder(body)
  const moov = order.indexOf('moov')
  const mdat = order.indexOf('mdat')
  if (moov < 0 || mdat < 0) return false
  return moov < mdat
}

/**
 * Remux MP4 so `moov` precedes `mdat` (`+faststart`) for progressive Range play.
 * Non-MP4 / ffmpeg failure → original buffer (never throws).
 */
export async function rewriteMp4Faststart(body: Buffer): Promise<Buffer> {
  if (!looksLikeMp4(body)) return body
  if (isMp4Faststart(body)) return body

  let dir = ''
  try {
    dir = await mkdtemp(join(tmpdir(), 'vi-faststart-'))
    const inPath = join(dir, 'in.mp4')
    const outPath = join(dir, 'out.mp4')
    await writeFile(inPath, body)
    const ok = await runFfmpeg([
      '-y',
      '-i',
      inPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      outPath,
    ])
    if (!ok) return body
    const out = await readFile(outPath)
    return out.length > 0 ? out : body
  } catch {
    return body
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * When mime suggests MP4 (or body looks like one), remux for progressive play.
 */
export async function maybeRewriteMp4Faststart(
  body: Buffer,
  mimeType?: string | null,
): Promise<Buffer> {
  const mime = (mimeType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (
    mime === 'video/mp4' ||
    mime === 'video/quicktime' ||
    mime === 'application/mp4' ||
    (!mime && looksLikeMp4(body)) ||
    (mime.startsWith('video/') && looksLikeMp4(body))
  ) {
    return rewriteMp4Faststart(body)
  }
  return body
}
