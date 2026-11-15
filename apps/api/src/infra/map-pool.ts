/**
 * Bounded concurrency for Promise-producing mappers (TOS sign bursts, etc.).
 */

export async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const n = Math.max(1, Math.floor(concurrency))
  if (items.length === 0) return []
  const out = new Array<R>(items.length)
  let next = 0

  async function worker(): Promise<void> {
    for (;;) {
      const i = next
      next += 1
      if (i >= items.length) return
      out[i] = await fn(items[i]!, i)
    }
  }

  const workers = Math.min(n, items.length)
  await Promise.all(Array.from({ length: workers }, () => worker()))
  return out
}
