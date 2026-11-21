import { useState, type ReactNode } from 'react'
import {
  accountLabel,
  jobPlaceLabel,
  type AdminWorkload,
} from '@vertexidea/shared'
import { Badge, IconButton, MoreHorizontal, Stat } from '@vertexidea/ui'
import { formatDateTime } from '../lib/datetime'
import { AdminJobDrawer } from './AdminJobDrawer'
import {
  formatElapsed,
  liveStatusLabel,
  liveStatusTone,
  taskRoleLabel,
} from './live-task'
import styles from './admin.module.css'

function countText(value: number | null): string {
  return value == null ? '—' : value.toLocaleString('zh-CN')
}

function limitHint(workload: AdminWorkload): string {
  if (workload.concurrencyLimit == null) return 'Worker 还没有上报槽位上限'
  if (workload.concurrencyLimitStale) return '心跳已中断，这是上次上报的槽位上限'
  return 'Worker 同时执行的槽位上限'
}

function activeHint(workload: AdminWorkload): string | undefined {
  const active = workload.concurrencyActive
  const limit = workload.concurrencyLimit
  if (active == null) return undefined
  if (limit == null || limit <= 0) return '队列里正在执行'
  const pct = Math.round((active / limit) * 1000) / 10
  return `${limit.toLocaleString('zh-CN')} 个槽位，占用 ${pct}%`
}

function waitingHint(workload: AdminWorkload): string | undefined {
  const delayed = workload.concurrencyDelayed
  if (delayed == null || delayed <= 0) return '还没开始执行'
  return `另有延迟 ${delayed.toLocaleString('zh-CN')}`
}

function openHint(workload: AdminWorkload): string | undefined {
  if (workload.taskTotal == null) return undefined
  const queued = workload.queuedJobs ?? 0
  const running = workload.runningJobs ?? 0
  const partial = workload.partialJobs ?? 0
  return `排队 ${queued.toLocaleString('zh-CN')} · 执行中 ${running.toLocaleString('zh-CN')} · 部分完成 ${partial.toLocaleString('zh-CN')}`
}

export function WorkloadPanel({
  workload,
  tasksOnly = false,
  tasksAction,
}: {
  workload: AdminWorkload
  tasksOnly?: boolean
  tasksAction?: ReactNode
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const slotsDiffer =
    workload.runningUnits != null &&
    workload.concurrencyActive != null &&
    workload.runningUnits !== workload.concurrencyActive
  const truncated =
    workload.taskTotal != null && workload.taskTotal > workload.tasks.length

  return (
    <>
      {tasksOnly ? null : (
      <>
      <div className={styles.stats}>
        <Stat
          label="当前总并发"
          value={countText(workload.concurrencyLimit)}
          hint={limitHint(workload)}
        />
        <Stat
          label="当前并发"
          value={countText(workload.concurrencyActive)}
          hint={activeHint(workload)}
        />
        <Stat
          label="排队"
          value={countText(workload.concurrencyWaiting)}
          hint={waitingHint(workload)}
        />
        <Stat
          label="总连接数"
          value={countText(workload.connectionTotal)}
          hint="数据库 + Redis + 入站"
        />
        <Stat
          label="未结束任务"
          value={countText(workload.taskTotal)}
          hint={openHint(workload)}
        />
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>连接</h2>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>来源</th>
                <th>数量</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {workload.connections.map((group) => (
                <ConnectionRows key={group.id} group={group} />
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.sectionNote}>
          总连接数是 PostgreSQL、Redis 和入站连接之和。页面长连接单独列出，方便看出有多少页面停在实时更新上。
        </p>
      </div>
      </>
      )}

      <div className={styles.panel} style={tasksOnly ? undefined : { marginTop: 14 }}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>当前任务</h2>
          <div className={styles.panelHeadAside}>
            <span className={styles.cellMeta}>
              {workload.taskTotal == null
                ? '读不到'
                : `${workload.taskTotal.toLocaleString('zh-CN')} 条未结束`}
            </span>
            {tasksAction}
          </div>
        </div>
        {workload.taskTotal == null ? (
          <p className={styles.empty}>当前任务暂时读不到。</p>
        ) : (
          <>
            {workload.breakdown.length > 0 ? (
              <p className={styles.sectionNote}>
                {workload.breakdown
                  .map(
                    (row) =>
                      `${jobPlaceLabel(row.module, row.feature)} ${liveStatusLabel(row.status)} ${row.count.toLocaleString('zh-CN')}`,
                  )
                  .join(' · ')}
              </p>
            ) : null}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>用户</th>
                    <th>任务</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th>进度</th>
                    <th>渠道</th>
                    <th>积分</th>
                    <th>已停留</th>
                    <th>最近更新</th>
                    <th>说明</th>
                    <th className={styles.colActions} />
                  </tr>
                </thead>
                <tbody>
                  {workload.tasks.length === 0 ? (
                    <tr>
                      <td className={styles.empty} colSpan={11}>
                        当前没有排队、执行中或部分完成的任务。
                      </td>
                    </tr>
                  ) : null}
                  {workload.tasks.map((task) => (
                    <tr
                      key={task.id}
                      className={styles.rowClickable}
                      onClick={() => setSelectedId(task.id)}
                    >
                      <td>
                        <div className={styles.cellMain}>
                          <span className={styles.cellTitle}>
                            {task.userDisplayName}
                          </span>
                          <span className={styles.cellMeta}>
                            {accountLabel({
                              phoneMasked: task.userPhoneMasked,
                              email: task.userEmail,
                            })}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.cellMain}>
                          <span className={styles.cellTitle}>
                            {jobPlaceLabel(task.module, task.feature)}
                          </span>
                          <span className={`${styles.cellMeta} ${styles.mono}`}>
                            {task.id}
                          </span>
                        </div>
                      </td>
                      <td>
                        {taskRoleLabel(task.role, task.parentId, task.unitIndex)}
                      </td>
                      <td>
                        <Badge tone={liveStatusTone(task.status)}>
                          {liveStatusLabel(task.status)}
                        </Badge>
                      </td>
                      <td className={styles.mono}>{task.progress}%</td>
                      <td>{task.providerKey?.trim() || '—'}</td>
                      <td className={styles.mono}>{task.costPoints}</td>
                      <td>{formatElapsed(task.ageMs)}</td>
                      <td className={styles.cellMeta}>
                        {formatDateTime(task.updatedAt)}
                      </td>
                      <td className={styles.noteCell} title={task.errorMessage ?? undefined}>
                        {task.errorMessage?.trim() || '—'}
                      </td>
                      <td className={styles.colActions}>
                        <IconButton
                          icon={MoreHorizontal}
                          aria-label={`查看任务 ${task.id}`}
                          iconSize={16}
                          onClick={(event) => {
                            event.stopPropagation()
                            setSelectedId(task.id)
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {truncated ? (
              <p className={styles.sectionNote}>
                先列出执行中和部分完成，其余按最近更新。一共{' '}
                {workload.taskTotal?.toLocaleString('zh-CN')} 条，这里显示{' '}
                {workload.tasks.length.toLocaleString('zh-CN')} 条。点一行可看执行步骤。
              </p>
            ) : (
              <p className={styles.sectionNote}>
                已停留从创建算起，含排队时间。点一行可看执行步骤。
              </p>
            )}
          </>
        )}
        {slotsDiffer ? (
          <p className={styles.sectionNote}>
            当前并发按 Worker 槽位计算，现在是{' '}
            {workload.concurrencyActive?.toLocaleString('zh-CN')}。数据库里状态为执行中的单任务是{' '}
            {workload.runningUnits?.toLocaleString('zh-CN')}。
          </p>
        ) : null}
      </div>

      <AdminJobDrawer jobId={selectedId} onClose={() => setSelectedId(null)} />
    </>
  )
}

function ConnectionRows({
  group,
}: {
  group: AdminWorkload['connections'][number]
}) {
  return (
    <>
      <tr>
        <td>{group.label}</td>
        <td className={styles.mono}>{countText(group.total)}</td>
        <td>{group.detail}</td>
      </tr>
      {group.rows.map((row) => (
        <tr key={`${group.id}:${row.label}`}>
          <td className={styles.connectionChild}>{row.label}</td>
          <td className={styles.mono}>{row.count.toLocaleString('zh-CN')}</td>
          <td />
        </tr>
      ))}
    </>
  )
}
