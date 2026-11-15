import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import sharp from 'sharp'
import {
  MEDIA_THUMB_MAX_EDGE,
  MEDIA_THUMB_QUALITY,
  thumbObjectKeyFor,
} from '@vertexidea/shared'
import type { ObjectStorePort } from './object-store.js'

const VIDEO_EXT_RE = /\.(mp4|webm|mov)$/i
const FFMPEG_TIMEOUT_MS = 60_000

function isVideoObjectKey(key: string): boolean {
  return VIDEO_EXT_RE.test(key) && !/\.thumb\.(webp|jpe?g)$/i.test(key)
}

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

/**
 * Read a video from object store, extract one frame, write `.thumb.webp` sibling.
 * Returns thumb key or null when ffmpeg/sharp/object store fails.
 */
export async function ensureVideoPosterThumb(
  objects: ObjectStorePort,
  videoObjectKey: string,
  opts: { maxEdge?: number; quality?: number } = {},
): Promise<string | null> {
  const key = videoObjectKey.trim()
  if (!key || !isVideoObjectKey(key)) return null

  const maxEdge = opts.maxEdge ?? MEDIA_THUMB_MAX_EDGE
  const quality = Math.round((opts.quality ?? MEDIA_THUMB_QUALITY) * 100)
  const thumbKey = thumbObjectKeyFor(key, 'webp')
  if (!thumbKey || thumbKey === key) return null

  let dir = ''
  try {
    const obj = await objects.getObject(key)
    dir = await mkdtemp(join(tmpdir(), 'vi-poster-'))
    const extMatch = key.match(/\.(mp4|webm|mov)$/i)
    const ext = (extMatch?.[1] ?? 'mp4').toLowerCase()
    const videoPath = join(dir, `src.${ext}`)
    const framePath = join(dir, 'frame.jpg')
    await writeFile(videoPath, obj.body)

    const ok = await runFfmpeg([
      '-y',
      '-ss',
      '0',
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      framePath,
    ])
    if (!ok) return null

    const frame = await readFile(framePath)
    const body = await sharp(frame)
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer()

    await objects.put({
      key: thumbKey,
      body,
      contentType: 'image/webp',
    })
    return thumbKey
  } catch {
    return null
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Authority for video poster dual keys at register/ingest.
 * Keep a distinct client thumb when present; otherwise ensure `.thumb.webp`.
 * Never returns the original video key as a fake thumb.
 * Contract: `.agents/standards/MEDIA_THUMBS.md`.
 */
export async function resolveVideoPosterThumb(
  objects: ObjectStorePort,
  objectKey: string,
  thumbObjectKey?: string | null,
  opts?: { maxEdge?: number; quality?: number },
): Promise<string | null> {
  const original = objectKey.trim()
  if (!original) return null
  const claimed = thumbObjectKey?.trim() || ''
  if (claimed && claimed !== original) return claimed
  return ensureVideoPosterThumb(objects, original, opts)
}
