import { spawn } from 'node:child_process'
import { probeFfprobeDurationSec } from '../modules/generation/videogen-duration.js'
import { trimmedDurationIssue } from '@vertexidea/shared'

const FFMPEG_TIMEOUT_MS = 120_000

/**
 * Re-encode [start, start+duration] to H.264/AAC with faststart.
 * Stream copy is intentionally not used: a keyframe cut can still
 * round past the model cap.
 * Returns the probed length in seconds.
 * Throws a Chinese Error when ffmpeg fails or the file is still outside the window.
 */
export async function encodeTrimWithinLimit(input: {
  inputPath: string
  outputPath: string
  startSec: number
  durationSec: number
  minSec: number
  maxSec: number
}): Promise<number> {
  let duration = input.durationSec
  let lastProbe: number | null = null
  let lastIssue: string | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const ok = await runTrim(
      input.inputPath,
      input.outputPath,
      input.startSec,
      duration,
    )
    if (!ok) throw new Error('视频裁剪失败')
    lastProbe = await probeFfprobeDurationSec(input.outputPath)
    if (lastProbe == null) throw new Error('无法确认裁剪后的时长')
    lastIssue = trimmedDurationIssue(lastProbe, input.minSec, input.maxSec)
    if (!lastIssue) return lastProbe
    if (!lastIssue.includes('超过上限')) break
    duration = Math.max(input.minSec, input.maxSec - 0.45 - attempt * 0.2)
  }
  throw new Error(lastIssue ?? '视频裁剪失败')
}

function runTrim(
  inputPath: string,
  outputPath: string,
  startSec: number,
  durationSec: number,
): Promise<boolean> {
  const videoArgs = [
    '-y',
    '-i',
    inputPath,
    '-ss',
    startSec.toFixed(3),
    '-t',
    durationSec.toFixed(3),
    '-map',
    '0:v:0',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
  ]
  return runFfmpeg([
    ...videoArgs,
    '-map',
    '0:a:0?',
    '-c:a',
    'aac',
    outputPath,
  ]).then((ok) => {
    if (ok) return true
    return runFfmpeg([...videoArgs, '-an', outputPath])
  })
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
