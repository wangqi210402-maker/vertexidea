type WaitReader = {
  getWaiting(
    start?: number,
    end?: number,
  ): Promise<Array<{ timestamp?: number }>>
}

export async function oldestWaitingMs(
  queue: WaitReader,
  now: number,
): Promise<number | null> {
  const rows = await queue.getWaiting(0, 0)
  const ts = rows[0]?.timestamp
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return null
  return Math.max(0, now - ts)
}
