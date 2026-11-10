import { statfs } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { AdminDiskSample } from '@vertexidea/shared'

type CpuTimes = { idle: number; total: number }

let previousCpu: CpuTimes | null = null

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

export function cpuPercentFromDelta(
  prev: CpuTimes,
  next: CpuTimes,
): number | null {
  const totalDelta = next.total - prev.total
  if (totalDelta <= 0) return null
  const idleDelta = next.idle - prev.idle
  const busy = 100 * (1 - idleDelta / totalDelta)
  return round1(Math.min(100, Math.max(0, busy)))
}

function readCpuTimes(): CpuTimes {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    const times = cpu.times
    idle += times.idle
    total += times.user + times.nice + times.sys + times.idle + times.irq
  }
  return { idle, total }
}

/** First call stores a baseline and returns null. Later calls are since the previous read. */
export function readHostCpuPercent(): number | null {
  const next = readCpuTimes()
  const prev = previousCpu
  previousCpu = next
  if (!prev) return null
  return cpuPercentFromDelta(prev, next)
}

export function diskFromStatfs(stat: {
  blocks: number
  bsize: number
  bavail: number
}): AdminDiskSample {
  const total = stat.blocks * stat.bsize
  const free = stat.bavail * stat.bsize
  const used = Math.max(0, total - free)
  return {
    totalMb: Math.round(total / (1024 * 1024)),
    freeMb: Math.round(free / (1024 * 1024)),
    usedPercent: total > 0 ? round1((100 * used) / total) : null,
  }
}

/** System drive of this process. The path itself is not returned. */
export async function readDisk(): Promise<AdminDiskSample> {
  const root = path.parse(process.cwd()).root || process.cwd()
  const stat = await statfs(root)
  return diskFromStatfs(stat)
}
