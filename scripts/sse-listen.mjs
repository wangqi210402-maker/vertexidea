#!/usr/bin/env node
/**
 * SSE listener for Vertexidea job events.
 *
 * Env / args:
 *   BASE_URL          default http://127.0.0.1:3000
 *   SSE_URL           full URL override (else built from BASE_URL + path)
 *   SSE_PATH          default /api/v0/events
 *   PROJECT_ID        query projectId (required unless SSE_URL includes it)
 *   TOKEN             Bearer token (optional but recommended)
 *   LAST_EVENT_ID     optional Last-Event-ID resume header
 *   TIMEOUT_MS        default 60000 — exit 124 on timeout
 *   EXIT_EVENTS       comma list, default job.succeeded,job.failed,job.terminal
 *
 * Prints each SSE frame. Exits 0 on job.succeeded / job.failed, or on
 * job.terminal with status succeeded|failed. Exits non-zero on timeout / down.
 *
 * Usage:
 *   node scripts/sse-listen.mjs
 *   PROJECT_ID=… TOKEN=… node scripts/sse-listen.mjs
 *   node scripts/sse-listen.mjs --url http://127.0.0.1:3001/api/v0/events
 */

const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '')
const SSE_PATH = process.env.SSE_PATH ?? '/api/v0/events'
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 60_000)
const EXIT_EVENTS = new Set(
  (process.env.EXIT_EVENTS ?? 'job.succeeded,job.failed,job.terminal')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)

function die(msg, code = 1) {
  console.error(`sse-listen: ${msg}`)
  process.exit(code)
}

function parseArgs(argv) {
  let url = process.env.SSE_URL ?? ''
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--url' || a === '-u') {
      url = argv[++i] ?? ''
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: node scripts/sse-listen.mjs [--url <SSE_URL>]
Env: BASE_URL SSE_URL SSE_PATH PROJECT_ID TOKEN LAST_EVENT_ID TIMEOUT_MS EXIT_EVENTS`)
      process.exit(0)
    }
  }
  return { url }
}

function buildUrl(override) {
  if (override) return override
  const projectId = process.env.PROJECT_ID ?? ''
  const u = new URL(`${BASE_URL}${SSE_PATH}`)
  if (projectId) u.searchParams.set('projectId', projectId)
  return u.toString()
}

function isDownError(err) {
  const code = err?.cause?.code ?? err?.code
  return (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'ABORT_ERR' ||
    err?.name === 'TimeoutError' ||
    err?.name === 'AbortError'
  )
}

function parseDataStatus(dataRaw) {
  if (!dataRaw) return null
  try {
    const parsed = JSON.parse(dataRaw)
    const payload = parsed?.data ?? parsed
    return payload?.status ?? null
  } catch {
    return null
  }
}

function shouldExit(eventName, dataRaw) {
  if (eventName === 'job.succeeded' || eventName === 'job.failed') return true
  if (eventName === 'job.terminal') {
    const status = parseDataStatus(dataRaw)
    return status === 'succeeded' || status === 'failed' || status == null
  }
  if (EXIT_EVENTS.has(eventName) && eventName !== 'job.terminal') return true
  return false
}

async function main() {
  const { url: urlArg } = parseArgs(process.argv.slice(2))
  const url = buildUrl(urlArg)
  if (!url.includes('projectId=') && !process.env.SSE_URL && !urlArg) {
    console.warn(
      'sse-listen: warning — PROJECT_ID unset; many APIs will 400/403 without it',
    )
  }

  const headers = {
    Accept: 'text/event-stream',
    'Cache-Control': 'no-cache',
  }
  if (process.env.TOKEN) {
    headers.Authorization = `Bearer ${process.env.TOKEN}`
  }
  if (process.env.LAST_EVENT_ID) {
    headers['Last-Event-ID'] = process.env.LAST_EVENT_ID
  }

  console.log(`sse-listen connecting ${url} (timeout ${TIMEOUT_MS}ms)`)

  const controller = new AbortController()
  const timer = setTimeout(() => {
    console.error(`sse-listen: timeout after ${TIMEOUT_MS}ms`)
    controller.abort()
    process.exit(124)
  }, TIMEOUT_MS)

  let res
  try {
    res = await fetch(url, { headers, signal: controller.signal })
  } catch (err) {
    clearTimeout(timer)
    if (isDownError(err)) {
      die(
        `API unreachable at ${url} (${err.cause?.code ?? err.code ?? err.name}). Is apps/api up?`,
      )
    }
    die(`connect failed: ${err.message ?? err}`)
  }

  if (!res.ok) {
    clearTimeout(timer)
    const text = await res.text().catch(() => '')
    die(`SSE HTTP ${res.status}: ${text.slice(0, 300)}`)
  }

  if (!res.body) {
    clearTimeout(timer)
    die('SSE response has no body')
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventName = 'message'
  let dataLines = []
  let eventId = ''

  const flush = () => {
    if (!eventName && dataLines.length === 0) return
    const dataRaw = dataLines.join('\n')
    const stamp = eventId ? ` id=${eventId}` : ''
    console.log(`[sse] event=${eventName || 'message'}${stamp}`)
    if (dataRaw) console.log(dataRaw)

    if (shouldExit(eventName, dataRaw)) {
      clearTimeout(timer)
      console.log(`sse-listen: terminal event ${eventName} — exit 0`)
      process.exit(0)
    }

    eventName = 'message'
    dataLines = []
    eventId = ''
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (line === '') {
          flush()
          continue
        }
        if (line.startsWith(':')) {
          console.log(`[sse] comment ${line.slice(1).trim()}`)
          continue
        }
        const colon = line.indexOf(':')
        const field = colon === -1 ? line : line.slice(0, colon)
        let val = colon === -1 ? '' : line.slice(colon + 1)
        if (val.startsWith(' ')) val = val.slice(1)

        if (field === 'event') eventName = val
        else if (field === 'data') dataLines.push(val)
        else if (field === 'id') eventId = val
        else if (field === 'retry') {
          /* ignore */
        }
      }
    }
    flush()
    clearTimeout(timer)
    die('SSE stream closed before terminal event', 2)
  } catch (err) {
    clearTimeout(timer)
    if (err?.name === 'AbortError') {
      process.exit(124)
    }
    if (isDownError(err)) {
      die(`stream error / API down: ${err.cause?.code ?? err.message}`)
    }
    die(`stream error: ${err.message ?? err}`)
  }
}

main()
