import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_BACKOFF_MS,
  isTransientError,
  runWithBackoff,
} from './auto-recover-load.ts'

function httpErr(
  status: number,
  message: string,
  opts?: { unauthorized?: boolean },
) {
  const err = new Error(message) as Error & {
    status: number
    isUnauthorized: boolean
  }
  err.status = status
  err.isUnauthorized = opts?.unauthorized ?? status === 401
  return err
}

describe('isTransientError', () => {
  it('treats 5xx and network TypeError as transient', () => {
    assert.equal(isTransientError(httpErr(502, 'bad gateway')), true)
    assert.equal(isTransientError(new TypeError('Failed to fetch')), true)
  })

  it('does not retry 401 or business 4xx', () => {
    assert.equal(isTransientError(httpErr(401, 'nope')), false)
    assert.equal(isTransientError(httpErr(400, 'bad')), false)
    assert.equal(isTransientError(httpErr(404, 'missing')), false)
  })

  it('treats 408 and 429 as transient', () => {
    assert.equal(isTransientError(httpErr(408, 'slow')), true)
    assert.equal(isTransientError(httpErr(429, 'slow down')), true)
  })
})

describe('runWithBackoff', () => {
  it('succeeds on second attempt after transient failure', async () => {
    let n = 0
    const waits: number[] = []
    const value = await runWithBackoff(
      async () => {
        n += 1
        if (n === 1) throw new TypeError('Failed to fetch')
        return 'ok'
      },
      {
        delaysMs: [0, 10, 20],
        sleep: async (ms) => {
          waits.push(ms)
        },
      },
    )
    assert.equal(value, 'ok')
    assert.equal(n, 2)
    assert.deepEqual(waits, [10])
  })

  it('throws immediately on non-transient error', async () => {
    let n = 0
    await assert.rejects(
      () =>
        runWithBackoff(
          async () => {
            n += 1
            throw httpErr(400, 'bad')
          },
          { delaysMs: DEFAULT_BACKOFF_MS, sleep: async () => undefined },
        ),
      (err: unknown) =>
        err instanceof Error &&
        (err as { status?: number }).status === 400 &&
        n === 1,
    )
  })

  it('throws last error after exhausting transient retries', async () => {
    let n = 0
    await assert.rejects(
      () =>
        runWithBackoff(
          async () => {
            n += 1
            throw httpErr(503, `down-${n}`)
          },
          {
            delaysMs: [0, 1, 1],
            sleep: async () => undefined,
          },
        ),
      (err: unknown) =>
        err instanceof Error && err.message === 'down-3' && n === 3,
    )
  })
})
