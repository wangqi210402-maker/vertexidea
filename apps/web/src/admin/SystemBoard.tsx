import { useState } from 'react'
import type {
  AdminStatusHistoryPoint,
  AdminSystemComponentState,
  AdminSystemStatus,
  AdminWorkload,
} from '@vertexidea/shared'
import { TrendChart, type ChartSeries } from './TrendChart'
import styles from './admin.module.css'

type Topic = 'host' | 'queue' | 'request' | 'jobs'
type RangeKey = 'live' | 'short' | 'day'

const TOPICS: { id: Topic; label: string }[] = [
  { id: 'host', label: '主机' },
  { id: 'queue', label: '队列' },
  { id: 'request', label: '请求' },
  { id: 'jobs', label: '任务' },
]

const RANGES: { id: RangeKey; label: string; note: string }[] = [
  { id: 'live', label: '2 分钟', note: '每 2 秒一个点' },
  { id: 'short', label: '5 分钟', note: '大约每 15 秒一个点' },
  { id: 'day', label: '24 小时', note: '每 5 分钟一个点' },
]

const STATE_LABEL: Record<AdminSystemComponentState, string> = {
  ok: '正常',
  degraded: '降级',
  down: '不可用',
}

function countText(value: number | null | undefined): string {
  return value == null ? '—' : value.toLocaleString('zh-CN')
}

function percentText(value: number | null): string {
  if (value == null) return '—'
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`
}

function durationText(ms: number | null): string {
  if (ms == null) return '—'
  const sec = Math.max(0, Math.round(ms / 1000))
  if (sec < 60) return `${sec} 秒`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  if (min < 60) return rem === 0 ? `${min} 分` : `${min} 分 ${rem} 秒`
  return `${Math.floor(min / 60)} 小时 ${min % 60} 分`
}

function milliText(value: number | null): string {
  if (value == null) return '—'
  if (value >= 1000) {
    return `${(value / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 秒`
  }
  return `${Math.round(value).toLocaleString('zh-CN')} ms`
}

function ratio(part: number | null, whole: number | null): number {
  if (part == null || whole == null || whole <= 0) return 0
  return Math.max(0, Math.min(1, part / whole))
}

function toneOf(part: number | null, whole: number | null): 'ok' | 'warn' | 'danger' {
  const used = ratio(part, whole)
  if (whole != null && part != null && part > whole) return 'danger'
  if (used >= 0.85) return 'warn'
  return 'ok'
}

function historyOf(status: AdminSystemStatus, range: RangeKey): AdminStatusHistoryPoint[] {
  if (range === 'live') return status.performance.historyLive
  if (range === 'short') return status.performance.history
  return status.performance.historyDay
}

function mbText(value: number | null): string {
  if (value == null) return '—'
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} MB`
}

function spaceText(mb: number | null): string {
  if (mb == null) return '—'
  if (mb >= 1024) {
    return `${(mb / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} GB`
  }
  return `${mb.toLocaleString('zh-CN')} MB`
}

function hostUseSeries(points: AdminStatusHistoryPoint[]): ChartSeries[] {
  return [
    {
      id: 'api-cpu',
      label: 'API CPU',
      color: 'var(--vi-accent)',
      values: points.map((point) => point.cpuPercent),
      format: percentText,
    },
    {
      id: 'worker-cpu',
      label: 'Worker CPU',
      color: 'var(--vi-ok)',
      values: points.map((point) => point.workerCpuPercent),
      format: percentText,
    },
    {
      id: 'disk',
      label: '磁盘已用',
      color: 'var(--vi-warn)',
      values: points.map((point) => point.diskUsedPercent),
      format: percentText,
    },
  ]
}

function hostMemorySeries(points: AdminStatusHistoryPoint[]): ChartSeries[] {
  return [
    {
      id: 'api-rss',
      label: 'API 内存',
      color: 'var(--vi-accent)',
      values: points.map((point) => point.apiRssMb),
      format: mbText,
    },
    {
      id: 'worker-rss',
      label: 'Worker 内存',
      color: 'var(--vi-ok)',
      values: points.map((point) => point.workerRssMb),
      format: mbText,
    },
  ]
}

function queueSeries(points: AdminStatusHistoryPoint[]): ChartSeries[] {
  return [
    {
      id: 'waiting',
      label: '等待',
      color: 'var(--vi-warn)',
      values: points.map((point) => point.queueWaiting),
      format: countText,
    },
    {
      id: 'delayed',
      label: '延迟',
      color: 'var(--vi-accent)',
      values: points.map((point) => point.queueDelayed),
      format: countText,
    },
  ]
}

function requestSeries(points: AdminStatusHistoryPoint[]): ChartSeries[] {
  return [
    {
      id: 'p95',
      label: '请求 p95',
      color: 'var(--vi-accent)',
      values: points.map((point) => point.requestP95),
      format: milliText,
    },
    {
      id: 'store',
      label: '对象存储',
      color: 'var(--vi-ok)',
      values: points.map((point) => point.objectStoreMs),
      format: milliText,
    },
  ]
}

function concurrencySeries(points: AdminStatusHistoryPoint[]): ChartSeries[] {
  return [
    {
      id: 'active',
      label: '当前并发',
      color: 'var(--vi-accent)',
      values: points.map((point) => point.concurrencyActive),
      format: countText,
    },
  ]
}

function latest(series: ChartSeries): string {
  for (let i = series.values.length - 1; i >= 0; i -= 1) {
    const value = series.values[i]
    if (value != null) return series.format(value)
  }
  return '—'
}

export function SystemBoard({ status }: { status: AdminSystemStatus }) {
  const [topic, setTopic] = useState<Topic>('host')
  const [range, setRange] = useState<RangeKey>('live')
  const workload = status.workload
  const points = historyOf(status, range)
  const rangeMeta = RANGES.find((item) => item.id === range) ?? RANGES[0]!
  const limit = workload?.concurrencyLimit ?? null
  const charts =
    topic === 'host'
      ? [
          { title: '占用', series: hostUseSeries(points), domain: 'percent' as const },
          { title: '内存', series: hostMemorySeries(points), domain: 'open' as const },
        ]
      : topic === 'queue'
        ? [{ title: '排队', series: queueSeries(points), domain: 'open' as const }]
        : topic === 'request'
          ? [{ title: '耗时', series: requestSeries(points), domain: 'open' as const }]
          : [
              {
                title: '并发',
                series: concurrencySeries(points),
                domain: limit == null ? ('open' as const) : ('ceiling' as const),
              },
            ]
  const readout = charts.flatMap((chart) => chart.series)

  return (
    <>
      <section className={styles.panel} aria-label="当前情况">
        <div className={styles.nowGrid}>
          <ConcurrencyCell workload={workload} />
          <QueueCell workload={workload} wait={status.performance.queueWaitMs} />
          <ConnectionCell workload={workload} />
          <TaskCell workload={workload} />
        </div>
        <div className={styles.healthRow}>
          {status.components.map((row) => (
            <div key={row.id} className={styles.healthItem} data-state={row.state}>
              <span className={styles.healthDot} />
              <span className={styles.healthName}>{row.label}</span>
              <span className={styles.healthState}>{STATE_LABEL[row.state]}</span>
              <span className={styles.healthDetail}>{row.detail}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.panel} style={{ marginTop: 14 }} aria-label="走势">
        <div className={styles.chartHead}>
          <div className={styles.switch} role="group" aria-label="看哪一项">
            {TOPICS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={topic === item.id}
                onClick={() => setTopic(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className={styles.switch} role="group" aria-label="时间范围">
            {RANGES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={range === item.id}
                onClick={() => setRange(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.readout}>
          {readout.map((item) => (
            <p key={item.id}>
              <i style={{ background: item.color }} />
              <span>{item.label}</span>
              <b>{latest(item)}</b>
            </p>
          ))}
          <TopicAside topic={topic} status={status} />
        </div>
        {points.length < 2 ? (
          <p className={styles.sectionNote}>
            曲线还在采集。{rangeMeta.note}，满两个点后出现走势。上面的数字是当前值。
          </p>
        ) : (
          <>
            {charts.map((chart) => (
              <div key={chart.title}>
                <p className={styles.chartSub}>{chart.title}</p>
                <TrendChart
                  times={points.map((point) => point.at)}
                  series={chart.series}
                  domain={chart.domain}
                  ceiling={topic === 'jobs' ? limit : null}
                  tickFormat={
                    chart.domain === 'percent'
                      ? (value) => `${Math.round(value)}%`
                      : topic === 'request'
                        ? (value) => milliText(value)
                        : chart.title === '内存'
                          ? (value) => mbText(value)
                          : (value) => countText(Math.round(value))
                  }
                  ariaLabel={`${rangeMeta.label} ${chart.title}`}
                />
              </div>
            ))}
            <p className={styles.sectionNote}>{chartNote(topic, rangeMeta.note, limit)}</p>
          </>
        )}
      </section>
    </>
  )
}

function chartNote(topic: Topic, rangeNote: string, limit: number | null): string {
  const tail = `${rangeNote}。鼠标停在曲线上可看该时刻的值。`
  if (topic === 'host') {
    return `占用是整机百分比，内存是进程实际占用，没有上限线。${tail}`
  }
  if (topic === 'queue') {
    return `队列没有上限。纵轴跟着等待和延迟的数量走，没有人排队时不标成 1。${tail}`
  }
  if (topic === 'jobs') {
    return limit == null
      ? `Worker 还没有上报并发上限。${tail}`
      : `虚线是并发上限 ${limit.toLocaleString('zh-CN')}。队列人数不占这张图。${tail}`
  }
  return tail
}

function TopicAside({
  topic,
  status,
}: {
  topic: Topic
  status: AdminSystemStatus
}) {
  const { performance } = status
  if (topic === 'host') {
    return (
      <>
        {performance.processes.map((proc) => (
          <p key={proc.id}>
            <span>{proc.label}事件循环</span>
            <b>{proc.eventLoopDelayMs == null ? '—' : `${proc.eventLoopDelayMs} ms`}</b>
          </p>
        ))}
        {performance.hosts.map((host) => (
          <p key={`${host.id}-disk`}>
            <span>{host.label}磁盘剩余</span>
            <b>{spaceText(host.disk?.freeMb ?? null)}</b>
          </p>
        ))}
      </>
    )
  }
  if (topic === 'queue') {
    return (
      <p>
        <span>最老等待</span>
        <b>{durationText(performance.queueWaitMs)}</b>
      </p>
    )
  }
  if (topic === 'request') {
    const { requests } = performance
    return (
      <>
        <p>
          <span>近 5 分钟请求</span>
          <b>{countText(requests.count)}</b>
        </p>
        <p>
          <span>5xx</span>
          <b>
            {countText(requests.errorCount)} ·{' '}
            {(requests.errorRate * 100).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%
          </b>
        </p>
      </>
    )
  }
  return (
    <>
      <p>
        <span>近 5 分钟成功</span>
        <b>{countText(performance.jobs.succeeded)}</b>
      </p>
      <p>
        <span>近 5 分钟失败</span>
        <b>{countText(performance.jobs.failed)}</b>
      </p>
      <p>
        <span>任务 p95</span>
        <b>{durationText(performance.jobs.p95)}</b>
      </p>
    </>
  )
}

function ConcurrencyCell({ workload }: { workload: AdminWorkload | undefined }) {
  const active = workload?.concurrencyActive ?? null
  const limit = workload?.concurrencyLimit ?? null
  const used = ratio(active, limit)
  const tone = toneOf(active, limit)
  return (
    <div className={styles.nowCell}>
      <p className={styles.nowLabel}>当前并发</p>
      <p className={styles.nowValue}>
        {countText(active)}
        <span> / {countText(limit)}</span>
      </p>
      <div className={styles.track} aria-hidden>
        <i className={styles.fill} data-tone={tone} style={{ width: `${used * 100}%` }} />
      </div>
      <p className={styles.nowHint}>
        {limit == null
          ? 'Worker 还没有上报槽位上限'
          : workload?.concurrencyLimitStale
            ? '心跳已中断，上限是上次上报的'
            : `槽位占用 ${(used * 100).toLocaleString('zh-CN', { maximumFractionDigits: 0 })}%`}
      </p>
    </div>
  )
}

function QueueCell({
  workload,
  wait,
}: {
  workload: AdminWorkload | undefined
  wait: number | null
}) {
  const waiting = workload?.concurrencyWaiting ?? null
  const delayed = workload?.concurrencyDelayed ?? 0
  return (
    <div className={styles.nowCell}>
      <p className={styles.nowLabel}>排队</p>
      <p className={styles.nowValue} data-tone={waiting != null && waiting > 0 ? 'warn' : undefined}>
        {countText(waiting)}
      </p>
      <p className={styles.nowHint}>
        无上限
        {delayed > 0 ? ` · 延迟 ${countText(delayed)}` : ''}
        {' · '}最老等待 {durationText(wait)}
      </p>
    </div>
  )
}

function ConnectionCell({ workload }: { workload: AdminWorkload | undefined }) {
  const groups = workload?.connections ?? []
  const parts = [
    { id: 'postgres', label: '数据库', color: 'var(--vi-accent)' },
    { id: 'redis', label: 'Redis', color: 'var(--vi-ok)' },
    { id: 'http', label: '入站', color: 'var(--vi-warn)' },
  ].map((item) => ({
    ...item,
    total: groups.find((group) => group.id === item.id)?.total ?? null,
  }))
  const known = parts.reduce((sum, item) => sum + (item.total ?? 0), 0)
  const sse = groups.find((group) => group.id === 'sse')
  const postgres = groups.find((group) => group.id === 'postgres')
  const apps = (postgres?.rows ?? [])
    .filter((row) => row.label.includes('·'))
    .map((row) => `${row.label} ${row.count}`)
    .join(' · ')
  return (
    <div className={styles.nowCell}>
      <p className={styles.nowLabel}>总连接数</p>
      <p className={styles.nowValue}>{countText(workload?.connectionTotal ?? null)}</p>
      <div className={styles.stack} aria-hidden>
        {known === 0
          ? null
          : parts.map((item) =>
              item.total == null || item.total <= 0 ? null : (
                <i
                  key={item.id}
                  style={{
                    width: `${(item.total / known) * 100}%`,
                    background: item.color,
                  }}
                />
              ),
            )}
      </div>
      <p className={styles.nowHint}>
        {parts.map((item) => `${item.label} ${countText(item.total)}`).join(' · ')}
        {sse?.total != null ? ` · 页面长连接 ${countText(sse.total)}` : ''}
      </p>
      {apps ? <p className={styles.nowHint}>{apps}</p> : null}
    </div>
  )
}

function TaskCell({ workload }: { workload: AdminWorkload | undefined }) {
  const parts = [
    { label: '排队', value: workload?.queuedJobs ?? null, color: 'var(--vi-warn)' },
    { label: '执行中', value: workload?.runningJobs ?? null, color: 'var(--vi-accent)' },
    { label: '部分完成', value: workload?.partialJobs ?? null, color: 'var(--vi-danger)' },
  ]
  const total = parts.reduce((sum, item) => sum + (item.value ?? 0), 0)
  return (
    <div className={styles.nowCell}>
      <p className={styles.nowLabel}>未结束任务</p>
      <p className={styles.nowValue}>{countText(workload?.taskTotal ?? null)}</p>
      <div className={styles.stack} aria-hidden>
        {total === 0
          ? null
          : parts.map((item) =>
              item.value == null || item.value <= 0 ? null : (
                <i
                  key={item.label}
                  style={{ width: `${(item.value / total) * 100}%`, background: item.color }}
                />
              ),
            )}
      </div>
      <p className={styles.nowHint}>
        {parts.map((item) => `${item.label} ${countText(item.value)}`).join(' · ')}
      </p>
    </div>
  )
}
