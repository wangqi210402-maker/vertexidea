import { spawn } from 'node:child_process'

const PROBE_TIMEOUT_MS = 20_000

/**
 * ffprobe `format.duration` in seconds, or null when the binary is missing,
 * the target is unreadable, or the probe times out.
 * `target` is an argv entry (URL or local path) — never a shell string.
 */
export function probeFfprobeDurationSec(target: string): Promise<number | null> {
  const trimmed = target.trim()
  if (!trimmed) return Promise.resolve(null)

  return new Promise((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (value: number | null) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(value)
    }

    const child = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        trimmed,
      ],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    )

    timer = setTimeout(() => {
      child.kill()
      finish(null)
    }, PROBE_TIMEOUT_MS)

    let out = ''
    child.stdout?.on('data', (chunk: Buffer | string) => {
      out += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      if (out.length > 256) out = out.slice(0, 256)
    })
    child.on('error', () => finish(null))
    child.on('close', () => {
      const n = Number(out.trim())
      finish(Number.isFinite(n) && n > 0 ? n : null)
    })
  })
}

/**
 * Probe an http(s) reference video. Non-HTTP targets are refused so a job
 * input cannot point ffprobe at a local path.
 */
export async function probeHttpVideoDurationSec(
  url: string,
): Promise<number | null> {
  const target = url.trim()
  if (!/^https?:\/\//i.test(target)) return null
  return probeFfprobeDurationSec(target)
}
