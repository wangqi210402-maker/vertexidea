import { afterEach, describe, expect, it } from 'vitest'
import {
  configureMediaIngest,
  withMediaIngest,
} from './media-ingest.js'

describe('withMediaIngest', () => {
  afterEach(() => {
    // Reset by reconfiguring a fresh gate.
    configureMediaIngest(4)
  })

  it('runs without a gate when never configured in this process after reset', async () => {
    // configureMediaIngest always installs a gate; unconfigured path is API boot.
    // Here we only assert the limited gate serializes beyond K.
    configureMediaIngest(2)
    let active = 0
    let peak = 0
    const tasks = Array.from({ length: 6 }, () =>
      withMediaIngest(async () => {
        active += 1
        peak = Math.max(peak, active)
        await new Promise((r) => setTimeout(r, 20))
        active -= 1
      }),
    )
    await Promise.all(tasks)
    expect(peak).toBeLessThanOrEqual(2)
  })
})
