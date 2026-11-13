/**
 * Process-wide gate for download → thumb → object put.
 * Worker calls configureMediaIngest at boot; API leaves it unset (no limit).
 */

type Gate = {
  limit: number
  active: number
  waiters: Array<() => void>
}

let gate: Gate | null = null

export function configureMediaIngest(limit: number): void {
  const n = Math.max(1, Math.floor(limit))
  gate = { limit: n, active: 0, waiters: [] }
}

export function mediaIngestLimit(): number | null {
  return gate?.limit ?? null
}

async function acquire(): Promise<void> {
  if (!gate) return
  if (gate.active < gate.limit) {
    gate.active += 1
    return
  }
  await new Promise<void>((resolve) => {
    gate!.waiters.push(() => {
      gate!.active += 1
      resolve()
    })
  })
}

function release(): void {
  if (!gate) return
  gate.active = Math.max(0, gate.active - 1)
  const next = gate.waiters.shift()
  if (next) next()
}

/** Run media ingest work under the configured concurrency cap. */
export async function withMediaIngest<T>(fn: () => Promise<T>): Promise<T> {
  if (!gate) return fn()
  await acquire()
  try {
    return await fn()
  } finally {
    release()
  }
}
