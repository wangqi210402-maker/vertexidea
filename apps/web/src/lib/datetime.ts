/** Product wall-clock timezone for all user-facing timestamps. */
export const DISPLAY_TIME_ZONE = 'Asia/Shanghai'

type DateTimeParts = {
  year: string
  month: string
  day: string
  hour: string
  minute: string
  second: string
}

const PART_KEYS = [
  'year',
  'month',
  'day',
  'hour',
  'minute',
  'second',
] as const

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

function parseInstant(input: string | number): Date | null {
  const d = new Date(input)
  return Number.isNaN(d.getTime()) ? null : d
}

function partsOf(d: Date): DateTimeParts {
  const bag: Partial<DateTimeParts> = {}
  for (const part of formatter.formatToParts(d)) {
    if (part.type === 'literal') continue
    if ((PART_KEYS as readonly string[]).includes(part.type)) {
      bag[part.type as keyof DateTimeParts] = part.value
    }
  }
  return {
    year: bag.year ?? '0000',
    month: bag.month ?? '00',
    day: bag.day ?? '00',
    hour: bag.hour === '24' ? '00' : (bag.hour ?? '00'),
    minute: bag.minute ?? '00',
    second: bag.second ?? '00',
  }
}

/** `YYYY-MM-DD HH:mm` in Beijing time. */
export function formatDateTime(iso: string): string {
  const d = parseInstant(iso)
  if (!d) return iso
  const p = partsOf(d)
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/** `MM-DD HH:mm` in Beijing time (compact lists). */
export function formatDateTimeShort(iso: string): string {
  const d = parseInstant(iso)
  if (!d) return iso
  const p = partsOf(d)
  return `${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/** `YYYY-MM-DD` in Beijing time. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = parseInstant(iso)
  if (!d) return iso.slice(0, 10)
  const p = partsOf(d)
  return `${p.year}-${p.month}-${p.day}`
}

/** `HH:mm:ss` in Beijing time (debug logs). */
export function formatTimeHms(ts: number): string {
  const d = parseInstant(ts)
  if (!d) return String(ts)
  const p = partsOf(d)
  return `${p.hour}:${p.minute}:${p.second}`
}
