import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mapPool } from './map-pool.js'

describe('mapPool', () => {
  it('preserves order with bounded concurrency', async () => {
    const active: number[] = []
    let peak = 0
    const out = await mapPool([1, 2, 3, 4, 5], 2, async (n) => {
      active.push(n)
      peak = Math.max(peak, active.length)
      await new Promise((r) => setTimeout(r, 10))
      active.splice(active.indexOf(n), 1)
      return n * 10
    })
    assert.deepEqual(out, [10, 20, 30, 40, 50])
    assert.ok(peak <= 2)
  })

  it('returns empty for empty input', async () => {
    assert.deepEqual(await mapPool([], 8, async (x) => x), [])
  })
})
