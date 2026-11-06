import { describe, expect, it } from 'vitest'
import {
  REALTIME_EVENT_TYPES,
  RealtimeEventType,
  isRealtimeEventEnvelope,
  isRealtimeEventType,
  type JobProgressEvent,
  type RealtimeEventEnvelope,
} from './realtime.js'

describe('RealtimeEventType', () => {
  it('exposes product-only event kinds (no vendor names)', () => {
    expect(REALTIME_EVENT_TYPES).toEqual([
      'job.progress',
      'job.succeeded',
      'job.failed',
      'job.chunk',
      'heartbeat',
    ])
    for (const kind of REALTIME_EVENT_TYPES) {
      expect(kind).not.toMatch(/openai|anthropic|replicate|sse|websocket/i)
    }
  })

  it('isRealtimeEventType accepts known kinds only', () => {
    expect(isRealtimeEventType('job.progress')).toBe(true)
    expect(isRealtimeEventType('heartbeat')).toBe(true)
    expect(isRealtimeEventType('job.queued')).toBe(false)
    expect(isRealtimeEventType('')).toBe(false)
  })
})

describe('isRealtimeEventEnvelope', () => {
  it('accepts a well-formed progress event', () => {
    const event: JobProgressEvent = {
      type: RealtimeEventType.JobProgress,
      jobId: 'job_1',
      seq: 1,
      ts: '2026-11-06T09:00:00.000Z',
      payload: { progress: 42 },
    }
    expect(isRealtimeEventEnvelope(event)).toBe(true)
  })

  it('accepts heartbeat without jobId', () => {
    const event: RealtimeEventEnvelope = {
      type: RealtimeEventType.Heartbeat,
      seq: 0,
      ts: '2026-11-06T09:00:00.000Z',
      payload: {},
    }
    expect(isRealtimeEventEnvelope(event)).toBe(true)
  })

  it('rejects missing fields or unknown type', () => {
    expect(isRealtimeEventEnvelope(null)).toBe(false)
    expect(isRealtimeEventEnvelope({ type: 'job.progress', seq: 1 })).toBe(
      false,
    )
    expect(
      isRealtimeEventEnvelope({
        type: 'vendor.ping',
        seq: 1,
        ts: '2026-11-06T09:00:00.000Z',
        payload: {},
      }),
    ).toBe(false)
  })
})
