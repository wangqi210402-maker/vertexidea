import { describe, expect, it, vi } from 'vitest'
import { executionSignal, phaseTimeoutMs } from './timeouts.js'

describe('executionSignal', () => {
  it('exposes reverse budget from phase policy', () => {
    expect(phaseTimeoutMs('reverse')).toBe(10 * 60 * 1000)
  })

  it('aborts after the phase timeout', async () => {
    vi.useFakeTimers()
    const { signal, clear } = executionSignal('upstream_submit', 50)
    expect(signal.aborted).toBe(false)
    vi.advanceTimersByTime(50)
    expect(signal.aborted).toBe(true)
    clear()
    vi.useRealTimers()
  })

  it('clear prevents abort when cleared early', () => {
    vi.useFakeTimers()
    const { signal, clear } = executionSignal('upstream_submit', 100)
    clear()
    vi.advanceTimersByTime(200)
    expect(signal.aborted).toBe(false)
    vi.useRealTimers()
  })
})
