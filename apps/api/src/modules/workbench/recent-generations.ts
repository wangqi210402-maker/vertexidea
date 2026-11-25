const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

/** Calendar day in Asia/Shanghai, `YYYY-MM-DD`. */
export function shanghaiDayKey(date: Date): string {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS)
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function shanghaiMidnight(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00+08:00`)
}

function shiftShanghaiDay(dayKey: string, deltaDays: number): string {
  const [year, month, day] = dayKey.split('-').map(Number)
  const utc = new Date(Date.UTC(year!, month! - 1, day!))
  utc.setUTCDate(utc.getUTCDate() + deltaDays)
  const nextYear = utc.getUTCFullYear()
  const nextMonth = String(utc.getUTCMonth() + 1).padStart(2, '0')
  const nextDay = String(utc.getUTCDate()).padStart(2, '0')
  return `${nextYear}-${nextMonth}-${nextDay}`
}

/** Earliest instant the workbench needs: start of yesterday in Shanghai. */
export function recentGenerationQueryStart(now: Date): Date {
  const today = shanghaiDayKey(now)
  return shanghaiMidnight(shiftShanghaiDay(today, -1))
}

/**
 * One complete Shanghai day of generated media.
 * Today, once anything has been generated today; otherwise all of yesterday.
 */
export function selectRecentGenerationDay<T extends { createdAt: Date }>(
  items: readonly T[],
  now: Date,
): T[] {
  const today = shanghaiDayKey(now)
  const todays = items.filter((item) => shanghaiDayKey(item.createdAt) === today)
  if (todays.length > 0) return todays
  const yesterday = shiftShanghaiDay(today, -1)
  return items.filter((item) => shanghaiDayKey(item.createdAt) === yesterday)
}
