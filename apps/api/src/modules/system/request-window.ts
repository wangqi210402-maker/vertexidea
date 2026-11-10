import { ApiPath, type AdminRequestWindow } from '@vertexidea/shared'

const WINDOW_MS = 300_000
const MAX_SAMPLES = 2_000

type RequestSample = {
  at: number
  status: number
  ms: number
}

const samples: RequestSample[] = []

export function shouldRecordRequest(url: string): boolean {
  const path = url.split('?')[0] ?? url
  if (path === '/health' || path === '/ready') return false
  if (path === ApiPath.adminSystemStatus) return false
  return true
}

export function recordRequest(input: {
  url: string
  status: number
  ms: number
  at?: number
}): void {
  if (!shouldRecordRequest(input.url)) return
  samples.push({
    at: input.at ?? Date.now(),
    status: input.status,
    ms: input.ms,
  })
  if (samples.length > MAX_SAMPLES) {
    samples.splice(0, samples.length - MAX_SAMPLES)
  }
}

export function resetRequestWindow(): void {
  samples.length = 0
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  )
  return Math.round(sorted[index] ?? 0)
}

export function summarizeRequests(now = Date.now()): AdminRequestWindow {
  const cutoff = now - WINDOW_MS
  while (samples.length > 0 && (samples[0]?.at ?? 0) < cutoff) {
    samples.shift()
  }
  const window = samples.filter((sample) => sample.at >= cutoff)
  const count = window.length
  const errorCount = window.filter((sample) => sample.status >= 500).length
  const latencies = window.map((sample) => sample.ms).sort((a, b) => a - b)
  return {
    windowSec: WINDOW_MS / 1000,
    count,
    errorCount,
    errorRate: count === 0 ? 0 : errorCount / count,
    p50: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
  }
}
