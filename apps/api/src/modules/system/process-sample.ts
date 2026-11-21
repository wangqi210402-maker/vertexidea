import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks'

/** Worker liveness key. Value is epoch milliseconds or a JSON sample. */
export const WORKER_HEARTBEAT_KEY = 'vertex:worker:heartbeat'
import { readDisk, readHostCpuPercent } from './host-sample.js'

export type ProcessSampleNumbers = {
  uptimeSec: number
  rssMb: number
  heapUsedMb: number
  eventLoopDelayMs: number
}

let histogram: IntervalHistogram | null = null

export function startEventLoopMonitor(): void {
  if (histogram) return
  histogram = monitorEventLoopDelay({ resolution: 20 })
  histogram.enable()
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/** Delay is since the previous read. The histogram resets after each sample. */
export function readProcessSample(): ProcessSampleNumbers {
  startEventLoopMonitor()
  const mem = process.memoryUsage()
  const delayMs = round1((histogram?.mean ?? 0) / 1e6)
  histogram?.reset()
  return {
    uptimeSec: Math.floor(process.uptime()),
    rssMb: round1(mem.rss / (1024 * 1024)),
    heapUsedMb: round1(mem.heapUsed / (1024 * 1024)),
    eventLoopDelayMs: delayMs,
  }
}

export type WorkerHostNumbers = {
  cpuPercent: number | null
  diskUsedPercent: number | null
  diskFreeMb: number | null
  diskTotalMb: number | null
}

export type ParsedWorkerHeartbeat = {
  at: number
  sample: ProcessSampleNumbers | null
  host: WorkerHostNumbers | null
  /** Worker slot cap. Null on heartbeats that did not report it. */
  concurrencyLimit: number | null
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export async function encodeWorkerHeartbeat(
  options: { now?: number; concurrencyLimit?: number } = {},
): Promise<string> {
  const now = options.now ?? Date.now()
  const sample = readProcessSample()
  let cpuPercent: number | null = null
  let diskUsedPercent: number | null = null
  let diskFreeMb: number | null = null
  let diskTotalMb: number | null = null
  try {
    cpuPercent = readHostCpuPercent()
  } catch {
    cpuPercent = null
  }
  try {
    const disk = await readDisk()
    diskUsedPercent = disk.usedPercent
    diskFreeMb = disk.freeMb
    diskTotalMb = disk.totalMb
  } catch {
    diskUsedPercent = null
    diskFreeMb = null
    diskTotalMb = null
  }
  const concurrencyLimit = positiveInt(options.concurrencyLimit)
  return JSON.stringify({
    t: now,
    ...sample,
    cpuPercent,
    diskUsedPercent,
    diskFreeMb,
    diskTotalMb,
    ...(concurrencyLimit == null ? {} : { concurrencyLimit }),
  })
}

function positiveInt(value: number | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null
  return Math.floor(value)
}

/** Numeric timestamps stay readable. JSON adds the process sample. */
export function parseWorkerHeartbeat(raw: string): ParsedWorkerHeartbeat | null {
  const trimmed = raw.trim()
  if (trimmed.startsWith('{')) {
    try {
      const value = JSON.parse(trimmed) as Record<string, unknown>
      const at = finite(value.t)
      if (at == null) return null
      const uptimeSec = finite(value.uptimeSec)
      const rssMb = finite(value.rssMb)
      const heapUsedMb = finite(value.heapUsedMb)
      const eventLoopDelayMs = finite(value.eventLoopDelayMs)
      const sample =
        uptimeSec == null ||
        rssMb == null ||
        heapUsedMb == null ||
        eventLoopDelayMs == null
          ? null
          : { uptimeSec, rssMb, heapUsedMb, eventLoopDelayMs }
      return {
        at,
        sample,
        host: hostFrom(value),
        concurrencyLimit: positiveLimit(value.concurrencyLimit),
      }
    } catch {
      return null
    }
  }
  const at = Number(trimmed)
  if (!Number.isFinite(at)) return null
  return { at, sample: null, host: null, concurrencyLimit: null }
}

function positiveLimit(value: unknown): number | null {
  const n = finite(value)
  if (n == null || n <= 0) return null
  return Math.floor(n)
}

function hostFrom(value: Record<string, unknown>): WorkerHostNumbers | null {
  const cpuPercent = finite(value.cpuPercent)
  const diskUsedPercent = finite(value.diskUsedPercent)
  const diskFreeMb = finite(value.diskFreeMb)
  const diskTotalMb = finite(value.diskTotalMb)
  if (
    cpuPercent == null &&
    diskUsedPercent == null &&
    diskFreeMb == null &&
    diskTotalMb == null
  ) {
    return null
  }
  return { cpuPercent, diskUsedPercent, diskFreeMb, diskTotalMb }
}
