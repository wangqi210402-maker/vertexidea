import { useEffect, useId, useRef, useState } from 'react'
import { Button, ChevronDown, ChevronLeft, ChevronRight, IconButton } from '@vertexidea/ui'
import styles from './admin.module.css'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function monthCells(year: number, month: number): Array<string | null> {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const lead = (firstDow + 6) % 7
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: Array<string | null> = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= count; day += 1) {
    cells.push(`${year}-${pad(month)}-${pad(day)}`)
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const next = new Date(Date.UTC(year, month - 1 + delta, 1))
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1 }
}

function triggerLabel(from: string, to: string): string {
  if (from && to) return from === to ? from : `${from} 至 ${to}`
  if (from) return `${from} 起`
  if (to) return `至 ${to}`
  return '全部时间'
}

type LedgerDateRangeProps = {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}

export function LedgerDateRange({ from, to, onChange }: LedgerDateRangeProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const anchor = from || to
  const initial = anchor
    ? { year: Number(anchor.slice(0, 4)), month: Number(anchor.slice(5, 7)) }
    : { year: new Date().getFullYear(), month: new Date().getMonth() + 1 }
  const [cursor, setCursor] = useState(initial)

  useEffect(() => {
    if (!open) return
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setPending(null)
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPending(null)
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (day: string) => {
    if (!pending) {
      setPending(day)
      return
    }
    const start = day < pending ? day : pending
    const end = day < pending ? pending : day
    setPending(null)
    onChange(start, end)
    setOpen(false)
  }

  const cells = monthCells(cursor.year, cursor.month)
  const shownFrom = pending ?? from
  const shownTo = pending ? '' : to
  const rangeStart = shownFrom && shownTo && shownFrom > shownTo ? shownTo : shownFrom
  const rangeEnd = shownFrom && shownTo && shownFrom > shownTo ? shownFrom : shownTo

  return (
    <div className={styles.dateRange} ref={rootRef}>
      <button
        type="button"
        className={styles.dateTrigger}
        aria-label="时间"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setPending(null)
          setOpen((current) => !current)
        }}
      >
        <span className={styles.dateTriggerText}>
          {triggerLabel(shownFrom, shownTo)}
        </span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {open ? (
        <div className={styles.datePanel} id={panelId} role="dialog" aria-label="选择日期">
          <div className={styles.dateHead}>
            <IconButton
              icon={ChevronLeft}
              aria-label="上个月"
              iconSize={16}
              onClick={() => setCursor((current) => shiftMonth(current.year, current.month, -1))}
            />
            <span className={styles.dateTitle}>
              {cursor.year}年{cursor.month}月
            </span>
            <IconButton
              icon={ChevronRight}
              aria-label="下个月"
              iconSize={16}
              onClick={() => setCursor((current) => shiftMonth(current.year, current.month, 1))}
            />
          </div>
          <div className={styles.dateGrid}>
            {WEEKDAYS.map((label) => (
              <span key={label} className={styles.dateDow}>
                {label}
              </span>
            ))}
            {cells.map((day, index) =>
              day ? (
                <button
                  key={day}
                  type="button"
                  className={[
                    styles.dateDay,
                    rangeStart && rangeEnd && day > rangeStart && day < rangeEnd
                      ? styles.dateDayIn
                      : '',
                    day === rangeStart || day === rangeEnd || day === pending
                      ? styles.dateDayOn
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => pick(day)}
                >
                  {Number(day.slice(8))}
                </button>
              ) : (
                <span key={`empty-${index}`} />
              ),
            )}
          </div>
          <div className={styles.dateFoot}>
            <span>{pending ? '再选结束日期' : '选择起止日期'}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPending(null)
                onChange('', '')
                setOpen(false)
              }}
            >
              清除
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
