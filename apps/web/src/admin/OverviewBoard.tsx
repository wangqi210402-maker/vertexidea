import type { AdminOverview, AdminSystemStatus } from '@vertexidea/shared'

import styles from './admin.module.css'

const STATE_LABEL = {
  ok: '正常',
  degraded: '不稳定',
  down: '中断',
} as const

function countText(value: number | null | undefined): string {
  if (value == null) return '—'
  return value.toLocaleString('zh-CN')
}

function dayLabel(day: string | undefined): string {
  if (!day || day.length < 10) return '今天'
  return `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日`
}

export function OverviewBoard({
  overview,
  status,
  loading,
  onOpen,
}: {
  overview: AdminOverview | null
  status: AdminSystemStatus | null
  loading: boolean
  onOpen: (path: string) => void
}) {
  const failed = status?.performance.jobs.failed ?? 0
  const waiting = status?.workload?.concurrencyWaiting ?? 0
  const trouble = (status?.components ?? []).filter((row) => row.state !== 'ok')
  const tone =
    !status && loading
      ? 'mute'
      : failed > 0 || trouble.some((row) => row.state === 'down')
        ? 'danger'
        : waiting > 0 || trouble.length > 0
          ? 'warn'
          : 'ok'

  return (
    <div className={styles.overview}>
      <section className={styles.attention} data-tone={tone} aria-label="需要处理">
        {tone === 'mute' ? (
          <p className={styles.attentionLead}>正在读取</p>
        ) : tone === 'ok' ? (
          <p className={styles.attentionLead}>现在没有要处理的事</p>
        ) : (
          <>
            <p className={styles.attentionLead}>需要看一下</p>
            {failed > 0 ? (
              <button type="button" className={styles.attentionItem} onClick={() => onOpen('/admin/jobs')}>
                近 5 分钟失败 {countText(failed)}
              </button>
            ) : null}
            {waiting > 0 ? (
              <button type="button" className={styles.attentionItem} onClick={() => onOpen('/admin/system')}>
                排队 {countText(waiting)}
              </button>
            ) : null}
            {trouble.map((row) => (
              <button
                key={row.id}
                type="button"
                className={styles.attentionItem}
                onClick={() => onOpen('/admin/system')}
              >
                {row.label} {STATE_LABEL[row.state]}
              </button>
            ))}
          </>
        )}
      </section>

      <section className={styles.panel} aria-label="今天">
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>今天 · {dayLabel(overview?.day)}</h2>
          <span className={styles.cellMeta}>上海时间 0 点起</span>
        </div>
        <div className={styles.dayGrid}>
          <DayCell
            label="新账号"
            value={countText(overview?.usersToday)}
            hint={overview ? `全站 ${countText(overview.usersTotal)}` : ' '}
          />
          <DayCell
            label="完成"
            value={countText(overview?.jobsSucceededToday)}
            hint="每一张，不含批次"
          />
          <DayCell
            label="失败"
            value={countText(overview?.jobsFailedToday)}
            hint={
              overview && overview.jobsCancelledToday > 0
                ? `取消 ${countText(overview.jobsCancelledToday)}`
                : '每一张，不含批次'
            }
            tone={overview && overview.jobsFailedToday > 0 ? 'danger' : undefined}
          />
          <DayCell
            label="充入"
            value={countText(overview?.rechargePointsToday)}
            hint="只计充值"
          />
          <DayCell
            label="消耗"
            value={countText(overview?.spentPointsToday)}
            hint="不含运营扣减"
          />
        </div>
      </section>

      <section className={styles.nowLine} aria-label="正在跑">
        <p>
          <span>并发</span>
          <b>
            {countText(status?.workload?.concurrencyActive)}
            <span> / {countText(status?.workload?.concurrencyLimit)}</span>
          </b>
        </p>
        <p>
          <span>排队</span>
          <b>{countText(status?.workload?.concurrencyWaiting)}</b>
          <span>无上限</span>
        </p>
        <p>
          <span>未结束</span>
          <b>{countText(status?.workload?.taskTotal ?? overview?.jobsOpen)}</b>
        </p>
        <button type="button" className={styles.textLink} onClick={() => onOpen('/admin/system')}>
          打开系统管理
        </button>
      </section>
    </div>
  )
}

function DayCell({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint: string
  tone?: 'danger'
}) {
  return (
    <div className={styles.dayCell}>
      <p className={styles.dayLabel}>{label}</p>
      <p className={styles.dayValue} data-tone={tone}>
        {value}
      </p>
      <p className={styles.dayHint}>{hint}</p>
    </div>
  )
}
