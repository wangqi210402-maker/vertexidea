/** JSON-serializable body stored for idempotent replay. */
export type IdempotencyBody = Record<string, unknown> | unknown[] | string | number | boolean | null

type IdempotencyRecord = {
  key: string
  route: string
  userId: string
  status: number
  body: IdempotencyBody
  createdAt: string
}

/**
 * In-memory Idempotency-Key store for covered writes.
 * Replay of the same key+route+user returns the original response body.
 */
export class IdempotencyStore {
  private readonly records = new Map<string, IdempotencyRecord>()

  private composite(userId: string, route: string, key: string): string {
    return `${userId}::${route}::${key}`
  }

  get(
    userId: string,
    route: string,
    key: string,
  ): IdempotencyRecord | undefined {
    return this.records.get(this.composite(userId, route, key))
  }

  set(
    userId: string,
    route: string,
    key: string,
    status: number,
    body: IdempotencyBody,
  ): void {
    this.records.set(this.composite(userId, route, key), {
      key,
      route,
      userId,
      status,
      body,
      createdAt: new Date().toISOString(),
    })
  }

  clear(): void {
    this.records.clear()
  }
}
