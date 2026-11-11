import { describe, expect, it, vi } from 'vitest'
import { drainWorker } from './drain.js'

describe('drainWorker', () => {
  it('pauses, waits until active jobs finish, then closes without force', async () => {
    const events: string[] = []
    let active = 2
    await drainWorker({
      worker: {
        async pause(doNotWaitActive) {
          events.push(`pause:${String(doNotWaitActive)}`)
        },
        async close(force) {
          events.push(`close:${String(force)}`)
        },
      },
      activeCount: async () => {
        const current = active
        active -= 1
        return Math.max(current, 0)
      },
      sleep: async () => {
        events.push('sleep')
      },
      now: () => 0,
      limitMs: 10,
    })
    expect(events[0]).toBe('pause:true')
    expect(events.at(-1)).toBe('close:false')
    expect(events).toContain('sleep')
  })

  it('still closes without force when the wait expires', async () => {
    const close = vi.fn(async () => undefined)
    let calls = 0
    await drainWorker({
      worker: {
        async pause() {
          return undefined
        },
        close,
      },
      activeCount: async () => 1,
      sleep: async () => {
        calls += 1
      },
      now: () => (calls > 0 ? 100 : 0),
      limitMs: 50,
    })
    expect(close).toHaveBeenCalledWith(false)
  })
})
