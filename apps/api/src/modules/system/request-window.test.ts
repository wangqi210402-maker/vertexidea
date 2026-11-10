import { describe, expect, it, beforeEach } from 'vitest'
import {
  recordRequest,
  resetRequestWindow,
  shouldRecordRequest,
  summarizeRequests,
} from './request-window.js'

const NOW = 1_700_000_000_000

describe('request window', () => {
  beforeEach(() => {
    resetRequestWindow()
  })

  it('skips probes and the system status route', () => {
    expect(shouldRecordRequest('/health')).toBe(false)
    expect(shouldRecordRequest('/ready?x=1')).toBe(false)
    expect(shouldRecordRequest('/api/v0/admin/system/status')).toBe(false)
    expect(shouldRecordRequest('/api/v0/jobs')).toBe(true)
  })

  it('summarizes 5xx rate and latency inside five minutes', () => {
    recordRequest({ url: '/api/v0/jobs', status: 200, ms: 10, at: NOW - 1_000 })
    recordRequest({ url: '/api/v0/jobs', status: 201, ms: 20, at: NOW - 2_000 })
    recordRequest({ url: '/api/v0/jobs', status: 500, ms: 30, at: NOW - 3_000 })
    recordRequest({ url: '/api/v0/jobs', status: 503, ms: 100, at: NOW - 4_000 })
    recordRequest({ url: '/health', status: 200, ms: 1, at: NOW - 1_000 })
    recordRequest({
      url: '/api/v0/jobs',
      status: 500,
      ms: 9_000,
      at: NOW - 301_000,
    })

    const summary = summarizeRequests(NOW)
    expect(summary.windowSec).toBe(300)
    expect(summary.count).toBe(4)
    expect(summary.errorCount).toBe(2)
    expect(summary.errorRate).toBe(0.5)
    expect(summary.p50).toBe(20)
    expect(summary.p95).toBe(100)
  })
})