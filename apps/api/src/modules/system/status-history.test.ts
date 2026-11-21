import { describe, expect, it } from 'vitest'
import {
  bucketStatusHistory,
  HISTORY_MAX_POINTS,
  HISTORY_RETENTION_MS,
  trimHistoryPoints,
} from './status-history.js'

const NOW = 1_700_000_000_000

function point(
  at: number,
  patch: { cpu?: number; queue?: number; p95?: number } = {},
) {
  return {
    at,
    cpuPercent: patch.cpu ?? null,
    workerCpuPercent: null,
    diskUsedPercent: null,
    apiRssMb: null,
    workerRssMb: null,
    queueWaiting: patch.queue ?? null,
    queueDelayed: null,
    oldestWaitMs: null,
    concurrencyActive: null,
    concurrencyLimit: null,
    requestP95: patch.p95 ?? null,
    jobsSucceeded: null,
    jobsFailed: null,
    jobP95: null,
    objectStoreMs: null,
  }
}

describe('24h status history', () => {
  it('drops samples older than 24 hours and keeps a hard cap', () => {
    const expired = point(NOW - HISTORY_RETENTION_MS - 1, { cpu: 1 })
    const edge = point(NOW - HISTORY_RETENTION_MS, { cpu: 2 })
    const fresh = point(NOW - 1_000, { cpu: 3 })
    expect(trimHistoryPoints([expired, edge, fresh], NOW).map((row) => row.cpuPercent)).toEqual([
      2,
      3,
    ])

    const crowded = Array.from({ length: HISTORY_MAX_POINTS + 10 }, (_, index) =>
      point(NOW - index * 1_000, { cpu: index }),
    )
    const kept = trimHistoryPoints(crowded, NOW)
    expect(kept).toHaveLength(HISTORY_MAX_POINTS)
    expect(kept[kept.length - 1]?.at).toBe(NOW)
  })

  it('keeps only the last two minutes when asked', () => {
    const kept = trimHistoryPoints(
      [
        point(NOW - 3 * 60 * 1000, { cpu: 1 }),
        point(NOW - 30_000, { cpu: 2 }),
        point(NOW, { cpu: 3 }),
      ],
      NOW,
      2 * 60 * 1000,
      60,
    )
    expect(kept.map((row) => row.cpuPercent)).toEqual([2, 3])
  })

  it('buckets a day into 5 minute peaks and averages', () => {
    const buckets = bucketStatusHistory(
      [
        point(0, { cpu: 10, queue: 1, p95: 20 }),
        point(60_000, { cpu: 30, queue: 9, p95: 80 }),
        point(5 * 60_000, { cpu: 40, queue: 2, p95: 15 }),
      ],
      5 * 60_000,
    )
    expect(buckets).toHaveLength(2)
    expect(buckets[0]).toMatchObject({
      at: 0,
      cpuPercent: 20,
      queueWaiting: 9,
      requestP95: 80,
    })
    expect(buckets[1]).toMatchObject({
      at: 5 * 60_000,
      cpuPercent: 40,
      queueWaiting: 2,
      requestP95: 15,
    })
  })

  it('keeps the latest concurrency cap and the peak of slots in use', () => {
    const buckets = bucketStatusHistory(
      [
        { ...point(0), concurrencyActive: 2, concurrencyLimit: 24 },
        { ...point(60_000), concurrencyActive: 8, concurrencyLimit: 16 },
        { ...point(5 * 60_000), concurrencyActive: 1, concurrencyLimit: 24 },
      ],
      5 * 60_000,
    )
    expect(buckets[0]).toMatchObject({ concurrencyActive: 8, concurrencyLimit: 16 })
    expect(buckets[1]).toMatchObject({ concurrencyActive: 1, concurrencyLimit: 24 })
  })
})