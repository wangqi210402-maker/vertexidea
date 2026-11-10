import { useCallback, useEffect, useState } from 'react'
import type {
  AdminStatusHistoryPoint,
  AdminSystemComponentState,
  AdminSystemStatus,
} from '@vertexidea/shared'
import { Badge, IconButton, Refresh, Stat } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { fetchAdminSystemStatus } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

const POLL_MS = 2_000

function formatMb(value: number | null): string {
  if (value == null) return '—'
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} MB`
}

function formatUptime(sec: number | null): string {
  if (sec == null) return '—'
  const hours = Math.floor(sec / 3600)
  const minutes = Math.floor((sec % 3600) / 60)
  const seconds = sec % 60
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  if (minutes > 0) return `${minutes} 分 ${seconds} 秒`
  return `${seconds} 秒`
}

function formatLatency(ms: number | null): string {
  return ms == null ? '—' : `${ms} ms`
}

function formatRate(rate: number): string {
  return `${(rate * 100).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`
}

function formatPercent(value: number | null): string {
  if (value == null) return '—'
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`
}

function formatSpace(mb: number | null): string {
  if (mb == null) return '—'
  if (mb >= 1024) {
    return `${(mb / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} GB`
  }
  return `${mb.toLocaleString('zh-CN')} MB`
}

function formatDuration(ms: number | null): string {
  if (ms == null) return '—'
  const sec = Math.max(0, Math.round(ms / 1000))
  if (sec < 60) return `${sec} 秒`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  if (min < 60) return rem === 0 ? `${min} 分` : `${min} 分 ${rem} 秒`
  const hours = Math.floor(min / 60)
  return `${hours} 小时 ${min % 60} 分`
}

function Sparkline({
  values,
  width = 128,
}: {
  values: Array<number | null>
  width?: number
}) {
  const present = values.filter((value): value is number => value != null)
  if (present.length < 2) return <span>—</span>
  const min = Math.min(...present)
  const max = Math.max(...present)
  const span = max - min || 1
  const height = 28
  const step = width / Math.max(1, values.length - 1)
  const points = values
    .map((value, index) => {
      if (value == null) return null
      const x = Math.round(index * step)
      const y = Math.round(height - ((value - min) / span) * (height - 4) - 2)
      return `${x},${y}`
    })
    .filter((point): point is string => point != null)
    .join(' ')
  return (
    <svg className={styles.spark} width={width} height={height} aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  )
}

const STATE_LABEL: Record<AdminSystemComponentState, string> = {
  ok: '正常',
  degraded: '降级',
  down: '不可用',
}

const STATE_TONE: Record<
  AdminSystemComponentState,
  'ok' | 'warn' | 'danger'
> = {
  ok: 'ok',
  degraded: 'warn',
  down: 'danger',
}

function latestValue(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i]
    if (value != null) return value
  }
  return null
}

function rangeOf(values: Array<number | null>): {
  min: number | null
  max: number | null
} {
  const present = values.filter((value): value is number => value != null)
  if (present.length === 0) return { min: null, max: null }
  return { min: Math.min(...present), max: Math.max(...present) }
}

function TrendRow({
  label,
  values,
  format,
  width,
}: {
  label: string
  values: Array<number | null>
  format: (value: number | null) => string
  width?: number
}) {
  const range = rangeOf(values)
  return (
    <tr>
      <td>{label}</td>
      <td>{format(range.min)}</td>
      <td>{format(latestValue(values))}</td>
      <td>{format(range.max)}</td>
      <td>
        <Sparkline values={values} width={width} />
      </td>
    </tr>
  )
}

function countText(value: number | null): string {
  return value == null ? '—' : value.toLocaleString('zh-CN')
}

function HistoryTable({
  points,
  width,
}: {
  points: AdminStatusHistoryPoint[]
  width?: number
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>指标</th>
            <th>最低</th>
            <th>最近</th>
            <th>最高</th>
            <th>走势</th>
          </tr>
        </thead>
        <tbody>
          <TrendRow
            label="API 主机 CPU"
            values={points.map((point) => point.cpuPercent)}
            format={formatPercent}
            width={width}
          />
          <TrendRow
            label="磁盘已用"
            values={points.map((point) => point.diskUsedPercent)}
            format={formatPercent}
            width={width}
          />
          <TrendRow
            label="队列等待"
            values={points.map((point) => point.queueWaiting)}
            format={countText}
            width={width}
          />
          <TrendRow
            label="最老等待"
            values={points.map((point) => point.oldestWaitMs)}
            format={formatDuration}
            width={width}
          />
          <TrendRow
            label="请求 p95"
            values={points.map((point) => point.requestP95)}
            format={formatLatency}
            width={width}
          />
          <TrendRow
            label="对象存储"
            values={points.map((point) => point.objectStoreMs)}
            format={formatLatency}
            width={width}
          />
          <TrendRow
            label="任务成功"
            values={points.map((point) => point.jobsSucceeded)}
            format={countText}
            width={width}
          />
          <TrendRow
            label="任务失败"
            values={points.map((point) => point.jobsFailed)}
            format={countText}
            width={width}
          />
          <TrendRow
            label="任务 p95"
            values={points.map((point) => point.jobP95)}
            format={formatDuration}
            width={width}
          />
        </tbody>
      </table>
    </div>
  )
}

export function SystemPage() {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const [data, setData] = useState<AdminSystemStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(
    async (quiet: boolean) => {
      if (!quiet) setLoading(true)
      try {
        const token = requireToken()
        setData(await fetchAdminSystemStatus(token))
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        if (!quiet) setLoading(false)
      }
    },
    [requireToken, onError],
  )

  useEffect(() => {
    void load(false)
    const timer = window.setInterval(() => {
      void load(true)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const checked =
    data == null
      ? null
      : new Date(data.checkedAt).toLocaleString('zh-CN', { hour12: false })

  return (
    <div>
      <div className={styles.pageHead}>
        <p className={styles.topbarDesc}>
          {checked ? `最近检查 ${checked}` : '依赖与任务队列'}
        </p>
        <div className={styles.pageActions}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading}
            onClick={() => void load(false)}
          />
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {loading && !data ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : data ? (
        <>
          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>运行状态</h2>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>组件</th>
                    <th>状态</th>
                    <th>耗时</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {data.components.map((row) => (
                    <tr key={row.id}>
                      <td>{row.label}</td>
                      <td>
                        <Badge tone={STATE_TONE[row.state]} dot>
                          {STATE_LABEL[row.state]}
                        </Badge>
                      </td>
                      <td>
                        {row.latencyMs == null ? '—' : `${row.latencyMs} ms`}
                      </td>
                      <td>{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className={styles.panel} style={{ marginTop: 14 }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>性能</h2>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>进程</th>
                    <th>状态</th>
                    <th>运行时长</th>
                    <th>内存</th>
                    <th>堆已用</th>
                    <th>事件循环</th>
                  </tr>
                </thead>
                <tbody>
                  {data.performance.processes.map((row) => (
                    <tr key={row.id}>
                      <td>{row.label}</td>
                      <td>
                        <Badge tone={STATE_TONE[row.state]} dot>
                          {STATE_LABEL[row.state]}
                        </Badge>
                      </td>
                      <td>{formatUptime(row.uptimeSec)}</td>
                      <td>{formatMb(row.rssMb)}</td>
                      <td>{formatMb(row.heapUsedMb)}</td>
                      <td>
                        {row.eventLoopDelayMs == null
                          ? '—'
                          : `${row.eventLoopDelayMs} ms`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className={styles.panel} style={{ marginTop: 14 }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>主机</h2>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>主机</th>
                    <th>状态</th>
                    <th>CPU</th>
                    <th>磁盘已用</th>
                    <th>磁盘剩余</th>
                  </tr>
                </thead>
                <tbody>
                  {data.performance.hosts.map((row) => (
                    <tr key={row.id}>
                      <td>{row.label}</td>
                      <td>
                        <Badge tone={STATE_TONE[row.state]} dot>
                          {STATE_LABEL[row.state]}
                        </Badge>
                      </td>
                      <td>{formatPercent(row.cpuPercent)}</td>
                      <td>{formatPercent(row.disk?.usedPercent ?? null)}</td>
                      <td>{formatSpace(row.disk?.freeMb ?? null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.sectionNote}>CPU 是整机占用，磁盘是系统盘。</p>
          </div>

          <div className={styles.stats} style={{ marginTop: 14 }}>
            <Stat
              label="近 5 分钟请求"
              value={data.performance.requests.count.toLocaleString('zh-CN')}
            />
            <Stat
              label="5xx"
              value={data.performance.requests.errorCount.toLocaleString(
                'zh-CN',
              )}
              hint={formatRate(data.performance.requests.errorRate)}
            />
            <Stat
              label="请求 p50"
              value={formatLatency(data.performance.requests.p50)}
            />
            <Stat
              label="请求 p95"
              value={formatLatency(data.performance.requests.p95)}
            />
            <Stat
              label="任务成功"
              value={data.performance.jobs.succeeded.toLocaleString('zh-CN')}
            />
            <Stat
              label="任务失败"
              value={data.performance.jobs.failed.toLocaleString('zh-CN')}
            />
            <Stat
              label="任务 p50"
              value={formatDuration(data.performance.jobs.p50)}
              hint="入队到结束"
            />
            <Stat
              label="任务 p95"
              value={formatDuration(data.performance.jobs.p95)}
              hint="入队到结束"
            />
            <Stat
              label="最老等待"
              value={formatDuration(data.performance.queueWaitMs)}
            />
          </div>

          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>最近 2 分钟</h2>
            </div>
            {data.performance.historyLive.length < 2 ? (
              <p className={styles.sectionNote}>正在采集，约 2 秒后出现实时走势。</p>
            ) : (
              <>
                <HistoryTable points={data.performance.historyLive} width={240} />
                <p className={styles.sectionNote}>
                  每 2 秒一个点，只保留最近 2 分钟。最低和最高是这段曲线里的值。
                </p>
              </>
            )}
          </div>

          <div className={styles.panel} style={{ marginTop: 14 }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>近 5 分钟变化</h2>
            </div>
            {data.performance.history.length < 2 ? (
              <p className={styles.sectionNote}>正在采集，约 15 秒后出现走势。</p>
            ) : (
              <HistoryTable points={data.performance.history} />
            )}
          </div>

          <div className={styles.panel} style={{ marginTop: 14 }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>最近 24 小时</h2>
            </div>
            {data.performance.historyDay.length < 2 ? (
              <p className={styles.sectionNote}>
                正在采集。每 5 分钟一个点，满两个点后出现走势。超过 24 小时的采样会删掉。
              </p>
            ) : (
              <>
                <HistoryTable points={data.performance.historyDay} width={240} />
                <p className={styles.sectionNote}>
                  每 5 分钟一个点。CPU 和磁盘取平均，排队和耗时取这段里的最高值。超过 24 小时的采样会删掉。
                </p>
              </>
            )}
          </div>
        </>
      ) : null}

      <div className={styles.quickLinks} style={{ marginTop: 14 }}>
        <button
          type="button"
          className={styles.quickLink}
          onClick={() => void navigate('/admin/channels')}
        >
          <span className={styles.quickLinkTitle}>渠道管理</span>
          <span className={styles.quickLinkMeta}>查看上游渠道连通性</span>
        </button>
      </div>
    </div>
  )
}
