import { useState, type MouseEvent } from 'react'
import styles from './admin.module.css'

export type ChartSeries = {
  id: string
  label: string
  color: string
  values: Array<number | null>
  format: (value: number | null) => string
}

const W = 640
const H = 220
const PAD = { l: 48, r: 12, t: 14, b: 28 }

function finite(values: Array<number | null>): number[] {
  return values.filter((value): value is number => value != null && Number.isFinite(value))
}

function niceMax(value: number): number {
  if (value <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(value)))
  const scaled = value / exp
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10
  return step * exp
}

function ticks(max: number): number[] {
  return [0, 0.25, 0.5, 0.75, 1].map((part) => max * part)
}

export function TrendChart({
  times,
  series,
  domain,
  ceiling,
  tickFormat,
  ariaLabel,
}: {
  times: string[]
  series: ChartSeries[]
  /** `open` scales to the data and is not a quota. `ceiling` keeps a limit line on the chart. */
  domain: 'percent' | 'open' | 'ceiling'
  ceiling?: number | null
  tickFormat: (value: number) => string
  ariaLabel: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const count = times.length
  const present = series.flatMap((item) => finite(item.values))
  const peak = present.length ? Math.max(...present) : 0
  const cap = ceiling != null && ceiling > 0 ? ceiling : null
  const emptyOpen = domain === 'open' && peak <= 0
  const max =
    domain === 'percent'
      ? 100
      : domain === 'ceiling'
        ? Math.max(cap ?? 0, peak, 1)
        : emptyOpen
          ? 1
          : niceMax(peak)
  const axisTicks = emptyOpen ? [0] : ticks(max)
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const xOf = (index: number) =>
    PAD.l + (count <= 1 ? innerW / 2 : (index / (count - 1)) * innerW)
  const yOf = (value: number) => PAD.t + innerH - (value / max) * innerH

  const paths = series.map((item) => {
    const line: string[] = []
    let pen = false
    item.values.forEach((value, index) => {
      if (value == null) {
        pen = false
        return
      }
      line.push(`${pen ? 'L' : 'M'}${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`)
      pen = true
    })
    return { item, d: line.join(' ') }
  })

  const timeLabel = (iso: string) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    return `${date.getMonth() + 1}/${date.getDate()} ${hh}:${mm}`
  }
  const marks =
    count < 2
      ? []
      : [0, Math.floor((count - 1) / 2), count - 1].filter(
          (index, position, all) => all.indexOf(index) === position,
        )

  const move = (event: MouseEvent<SVGSVGElement>) => {
    if (count < 1) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * W
    const ratio = (x - PAD.l) / innerW
    const index = Math.round(ratio * Math.max(0, count - 1))
    setHover(Math.max(0, Math.min(count - 1, index)))
  }

  const tipLeft =
    hover == null || count < 1 ? 0 : Math.min(78, Math.max(8, (xOf(hover) / W) * 100))

  return (
    <div className={styles.chartStage}>
      <svg
        className={styles.chartSvg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        onMouseMove={move}
        onMouseLeave={() => setHover(null)}
      >
        {axisTicks.map((value) => (
          <g key={value}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={yOf(value)}
              y2={yOf(value)}
              className={styles.chartGrid}
            />
            <text
              x={PAD.l - 8}
              y={yOf(value) + 4}
              textAnchor="end"
              className={styles.chartTick}
            >
              {tickFormat(value)}
            </text>
          </g>
        ))}
        {domain === 'ceiling' && cap != null ? (
          <g>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={yOf(Math.min(cap, max))}
              y2={yOf(Math.min(cap, max))}
              className={styles.chartLimit}
            />
            <text
              x={W - PAD.r}
              y={
                yOf(Math.min(cap, max)) < PAD.t + 18
                  ? yOf(Math.min(cap, max)) + 14
                  : yOf(Math.min(cap, max)) - 6
              }
              textAnchor="end"
              className={styles.chartLimitLabel}
            >
              上限 {tickFormat(cap)}
            </text>
          </g>
        ) : null}
        {paths.map(({ item, d }) =>
          d ? (
            <path
              key={item.id}
              d={d}
              fill="none"
              stroke={item.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null,
        )}
        {hover != null && count > 0 ? (
          <line
            x1={xOf(hover)}
            x2={xOf(hover)}
            y1={PAD.t}
            y2={H - PAD.b}
            className={styles.chartCursor}
          />
        ) : null}
        {marks.map((index) => (
          <text
            key={index}
            x={xOf(index)}
            y={H - 8}
            textAnchor={index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'}
            className={styles.chartTick}
          >
            {timeLabel(times[index] ?? '')}
          </text>
        ))}
      </svg>
      {hover != null ? (
        <div className={styles.chartTip} style={{ left: `${tipLeft}%` }}>
          <p className={styles.chartTipTime}>{timeLabel(times[hover] ?? '')}</p>
          {series.map((item) => (
            <p key={item.id} className={styles.chartTipRow}>
              <i style={{ background: item.color }} />
              <span>{item.label}</span>
              <b>{item.format(item.values[hover] ?? null)}</b>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
