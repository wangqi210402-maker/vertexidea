import { describe, expect, it } from 'vitest'
import { INFLIGHT_GRACE_MS } from './types.js'
import { WORKER_DOWN_HEARTBEAT_MS, WORKER_UNAVAILABLE_REASON } from './types.js'
import { deriveTruth } from './truth.js'

describe('deriveTruth', () => {
  it('never shows running unless Bull is active', () => {
    const waiting = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'waiting',
      ageMs: 1_000,
      workerHeartbeatAgeMs: 0,
      live: { status: 'running', progress: 40 },
    })
    expect(waiting.displayStatus).toBe('queued')
    expect(waiting.action).toBe('demote_live')

    const active = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'active',
      ageMs: null,
      workerHeartbeatAgeMs: 0,
      live: null,
    })
    expect(active.displayStatus).toBe('running')
    expect(active.action).toBe('keep')
  })

  it('settles waiting jobs when worker heartbeat is down past grace', () => {
    const truth = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'waiting',
      ageMs: INFLIGHT_GRACE_MS,
      workerHeartbeatAgeMs: WORKER_DOWN_HEARTBEAT_MS + 1,
      live: null,
    })
    expect(truth.action).toBe('settle_failed')
    expect(truth.reason).toBe(WORKER_UNAVAILABLE_REASON)
  })

  it('settles orphaned live-running waiting jobs past grace even if heartbeat is fresh', () => {
    const truth = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'waiting',
      ageMs: INFLIGHT_GRACE_MS,
      workerHeartbeatAgeMs: 0,
      live: { status: 'running', progress: 12 },
    })
    expect(truth.action).toBe('settle_failed')
    expect(truth.reason).toBe(WORKER_UNAVAILABLE_REASON)
  })

  it('releases terminal pg rows', () => {
    expect(
      deriveTruth({
        pgStatus: 'succeeded',
        bullPresence: 'completed',
        ageMs: null,
        workerHeartbeatAgeMs: null,
        live: { status: 'running', progress: 100 },
      }).action,
    ).toBe('release')
  })

  it('requeues missing open rows past grace', () => {
    const truth = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'missing',
      ageMs: INFLIGHT_GRACE_MS,
      workerHeartbeatAgeMs: 0,
      live: null,
    })
    expect(truth.action).toBe('requeue')
  })

  it('settles failed bull jobs', () => {
    const truth = deriveTruth({
      pgStatus: 'queued',
      bullPresence: 'failed',
      ageMs: null,
      workerHeartbeatAgeMs: 0,
      live: { status: 'running', progress: 5 },
    })
    expect(truth.action).toBe('settle_failed')
  })
})
