import { describe, expect, it } from 'vitest'
import { cpuPercentFromDelta, diskFromStatfs } from './host-sample.js'
import { summarizeJobWindow } from './job-window.js'

describe('host and job samples', () => {
  it('turns a cpu time delta into a busy percent', () => {
    expect(
      cpuPercentFromDelta(
        { idle: 100, total: 200 },
        { idle: 150, total: 300 },
      ),
    ).toBe(50)
    expect(
      cpuPercentFromDelta({ idle: 10, total: 10 }, { idle: 10, total: 10 }),
    ).toBeNull()
  })

  it('computes disk free space without a path', () => {
    const disk = diskFromStatfs({ blocks: 1000, bsize: 1024 * 1024, bavail: 250 })
    expect(disk.totalMb).toBe(1000)
    expect(disk.freeMb).toBe(250)
    expect(disk.usedPercent).toBe(75)
  })

  it('counts succeeded and failed jobs and their durations', () => {
    const summary = summarizeJobWindow([
      { status: 'succeeded', durationMs: 2_000 },
      { status: 'failed', durationMs: 8_000 },
    ])
    expect(summary.succeeded).toBe(1)
    expect(summary.failed).toBe(1)
    expect(summary.p50).toBe(2_000)
    expect(summary.p95).toBe(8_000)
  })
})