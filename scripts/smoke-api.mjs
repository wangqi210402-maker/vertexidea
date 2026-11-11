#!/usr/bin/env node
/**
 * Local API smoke — health (+ optional login / create-job placeholders).
 *
 * Env:
 *   BASE_URL          default http://127.0.0.1:3000
 *   HEALTH_PATH       default /health
 *   READY_PATH        default /ready (set empty to skip)
 *   TOKEN             Bearer token (skips login when set)
 *   PHONE / PASSWORD  optional login against POST /api/v0/auth/login
 *   SMOKE_LOGIN=1     force login even if TOKEN set (TOKEN wins after login)
 *   SMOKE_CREATE_JOB=1  POST /api/v0/jobs placeholder (requires TOKEN)
 *   TIMEOUT_MS        default 8000
 *
 * No real provider calls — job create is a contract placeholder only.
 */

const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '')
const HEALTH_PATH = process.env.HEALTH_PATH ?? '/health'
const READY_PATH =
  process.env.READY_PATH === undefined ? '/ready' : process.env.READY_PATH
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 8000)
const API_V0 = '/api/v0'

function die(msg, code = 1) {
  console.error(`smoke-api: ${msg}`)
  process.exit(code)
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

async function request(path, init = {}) {
  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init.headers ?? {}),
      },
    })
    const text = await res.text()
    let body = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
    }
    return { url, status: res.status, ok: res.ok, body, headers: res.headers }
  } catch (err) {
    if (isDownError(err)) {
      die(
        `API unreachable at ${url} (${err.cause?.code ?? err.code ?? err.name}). Is apps/api listening on BASE_URL?`,
      )
    }
    die(`request failed: ${err.message ?? err}`)
  } finally {
    clearTimeout(timer)
  }
}

function summarizeBody(body) {
  if (body == null) return '(empty)'
  if (typeof body === 'string') return body.slice(0, 200)
  try {
    return JSON.stringify(body).slice(0, 240)
  } catch {
    return String(body)
  }
}

async function checkProbe(label, path) {
  console.log(`→ ${label} GET ${path}`)
  const res = await request(path)
  if (!res.ok) {
    die(`${label} failed: HTTP ${res.status} ${summarizeBody(res.body)}`)
  }
  console.log(`✓ ${label} HTTP ${res.status} ${summarizeBody(res.body)}`)
  return res
}

async function maybeLogin() {
  const phone = process.env.PHONE
  const password = process.env.PASSWORD
  const force = process.env.SMOKE_LOGIN === '1'
  let token = process.env.TOKEN ?? ''

  if (token && !force) {
    console.log('→ login skipped (TOKEN set)')
    return token
  }
  if (!phone || !password) {
    if (force) die('SMOKE_LOGIN=1 requires PHONE and PASSWORD')
    console.log('→ login skipped (set PHONE+PASSWORD or TOKEN)')
    return token
  }

  console.log(`→ login POST ${API_V0}/auth/login`)
  const res = await request(`${API_V0}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, password }),
  })
  if (!res.ok) {
    die(`login failed: HTTP ${res.status} ${summarizeBody(res.body)}`)
  }
  const data = res.body?.data ?? res.body
  token = data?.token ?? ''
  if (!token) {
    die(`login response missing token: ${summarizeBody(res.body)}`)
  }
  console.log(`✓ login ok (token length ${token.length})`)
  return token
}

async function maybeCreateJob(token) {
  if (process.env.SMOKE_CREATE_JOB !== '1') {
    console.log('→ create-job skipped (set SMOKE_CREATE_JOB=1 to enable)')
    return
  }
  if (!token) {
    die('SMOKE_CREATE_JOB=1 requires TOKEN or successful login')
  }

  const idem = process.env.IDEMPOTENCY_KEY ?? `smoke-${Date.now()}`
  const body = {
    module: process.env.JOB_MODULE ?? 'imagegen',
    feature: process.env.JOB_FEATURE ?? 'creative',
    input: { prompt: process.env.JOB_PROMPT ?? 'smoke placeholder — no provider' },
  }

  console.log(`→ create-job POST ${API_V0}/jobs (placeholder)`)
  const res = await request(`${API_V0}/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': idem,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    die(`create-job failed: HTTP ${res.status} ${summarizeBody(res.body)}`)
  }
  const job = res.body?.data ?? res.body
  console.log(
    `✓ create-job HTTP ${res.status} id=${job?.id ?? '?'} status=${job?.status ?? '?'}`,
  )
}

async function main() {
  console.log(`smoke-api BASE_URL=${BASE_URL} timeout=${TIMEOUT_MS}ms`)
  await checkProbe('health', HEALTH_PATH)
  if (READY_PATH) {
    await checkProbe('ready', READY_PATH)
  }
  const token = await maybeLogin()
  await maybeCreateJob(token)
  console.log('smoke-api: PASS')
}

main()
