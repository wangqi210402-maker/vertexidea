import { useCallback, useEffect, useState } from 'react'
import {
  JobStatus,
  accountLabel,
  jobPlaceLabel,
  jobStatusLabelZh,
  type AdminJobRow,
  type ModuleId,
} from '@vertexidea/shared'
import {
  Badge,
  ChevronLeft,
  ChevronRight,
  IconButton,
  MoreHorizontal,
  Refresh,
  SearchField,
  Select,
} from '@vertexidea/ui'
import { fetchAdminJobs } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import { jobSpan, liveStatusLabel, liveStatusTone, taskRoleLabel } from './live-task'
import { AdminJobDrawer } from './AdminJobDrawer'
import { LedgerDateRange } from './LedgerDateRange'
import styles from './admin.module.css'

const PAGE_SIZE = 50

const JOB_MODULES: { id: ModuleId; label: string }[] = [
  { id: 'effectgen', label: '顶点创想' },
  { id: 'imagegen', label: '生图' },
  { id: 'videogen', label: '视频生成' },
  { id: 'replicate', label: '详情页复刻' },
]

const JOB_STATUSES = [
  JobStatus.Queued,
  JobStatus.Running,
  JobStatus.Partial,
  JobStatus.Succeeded,
  JobStatus.Failed,
  JobStatus.Cancelled,
  JobStatus.Archived,
] as const


export function AdminJobsPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<AdminJobRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [userInput, setUserInput] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const next = userInput.trim()
    const id = window.setTimeout(() => setQ(next), 300)
    return () => window.clearTimeout(id)
  }, [userInput])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const result = await fetchAdminJobs(token, {
        q,
        page,
        pageSize: PAGE_SIZE,
        from: from || undefined,
        to: to || undefined,
        status: status || undefined,
        module: moduleId || undefined,
      })
      setItems(result.items)
      setTotal(result.total)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q, page, from, to, status, moduleId])

  useEffect(() => {
    void load()
  }, [load])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div>
      <div className={styles.pageHead}>
        <div className={styles.ledgerFilters}>
          <LedgerDateRange
            from={from}
            to={to}
            onChange={(nextFrom, nextTo) => {
              setFrom(nextFrom)
              setTo(nextTo)
              setPage(1)
            }}
          />
          <SearchField
            className={styles.ledgerUser}
            value={userInput}
            onChange={(e) => {
              setUserInput(e.target.value)
              setPage(1)
            }}
            onClear={() => {
              setUserInput('')
              setPage(1)
            }}
            placeholder="用户 / 任务 ID"
            aria-label="用户"
          />
          <Select
            className={styles.ledgerFilter}
            aria-label="状态"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">全部状态</option>
            {JOB_STATUSES.map((id) => (
              <option key={id} value={id}>
                {jobStatusLabelZh(id)}
              </option>
            ))}
          </Select>
          <Select
            className={styles.ledgerFilter}
            aria-label="模块"
            value={moduleId}
            onChange={(e) => {
              setModuleId(e.target.value)
              setPage(1)
            }}
          >
            <option value="">全部模块</option>
            {JOB_MODULES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.pageActions}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading}
            onClick={() => void load()}
          />
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>任务队列</h2>
          <span className={styles.cellMeta}>
            {loading && items.length === 0 ? '加载中…' : `${total} 条`}
          </span>
        </div>
        {loading && items.length === 0 ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无任务</p>
        ) : (
          <>
            <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>序号</th>
                  <th>用户</th>
                  <th>模块</th>
                  <th>角色</th>
                  <th>消耗</th>
                  <th>进度</th>
                  <th>历时</th>
                  <th>更新</th>
                  <th>状态</th>
                  <th>说明</th>
                  <th className={styles.colActions} />
                </tr>
              </thead>
              <tbody>
                {items.map((j, index) => (
                  <tr
                    key={j.id}
                    className={styles.rowClickable}
                    onClick={() => setSelectedId(j.id)}
                  >
                    <td className={styles.mono}>
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </td>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>
                          {j.userDisplayName}
                        </span>
                        <span className={styles.cellMeta}>
                          {accountLabel({
                            phoneMasked: j.userPhoneMasked,
                            email: j.userEmail,
                          })}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>
                          {jobPlaceLabel(j.module, j.feature)}
                        </span>
                        <span className={`${styles.cellMeta} ${styles.mono}`}>
                          {j.id}
                        </span>
                      </div>
                    </td>
                    <td>{taskRoleLabel(j.role, j.parentId)}</td>
                    <td className={styles.mono}>{j.costPoints}</td>
                    <td className={styles.mono}>{j.progress}%</td>
                    <td>{jobSpan(j.createdAt, j.updatedAt, j.status)}</td>
                    <td className={styles.cellMeta}>
                      {formatDateTime(j.updatedAt)}
                    </td>
                    <td>
                      <Badge tone={liveStatusTone(j.status)}>
                        {liveStatusLabel(j.status)}
                      </Badge>
                    </td>
                    <td className={styles.noteCell} title={j.errorMessage ?? undefined}>
                      {j.errorMessage?.trim() || '—'}
                    </td>
                    <td className={styles.colActions}>
                      <IconButton
                        icon={MoreHorizontal}
                        aria-label={`查看任务 ${j.id}`}
                        iconSize={16}
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedId(j.id)
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <div className={styles.pager}>
              <span className={styles.cellMeta}>
                共 {total} 条 · 第 {page} / {totalPages} 页
              </span>
              <div className={styles.pagerBtns}>
                <IconButton
                  icon={ChevronLeft}
                  aria-label="上一页"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                />
                <IconButton
                  icon={ChevronRight}
                  aria-label="下一页"
                  disabled={page >= totalPages || loading}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                />
              </div>
            </div>
          </>
        )}
      </div>

      <AdminJobDrawer
        jobId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}
