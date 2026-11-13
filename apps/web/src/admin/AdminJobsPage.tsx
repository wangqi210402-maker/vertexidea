import { useCallback, useEffect, useState } from 'react'
import { accountLabel, type AdminJobRow } from '@vertexidea/shared'
import { Badge, IconButton, MoreHorizontal, Refresh, SearchField } from '@vertexidea/ui'
import { fetchAdminJobs } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import { AdminJobDrawer } from './AdminJobDrawer'
import styles from './admin.module.css'

const PAGE_SIZE = 50

function statusTone(
  status: AdminJobRow['status'],
): 'ok' | 'warn' | 'danger' | 'accent' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed' || status === 'cancelled') return 'danger'
  if (status === 'running' || status === 'partial') return 'accent'
  if (status === 'queued') return 'warn'
  return 'neutral'
}

export function AdminJobsPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<AdminJobRow[]>([])
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const result = await fetchAdminJobs(token, {
        q,
        page,
        pageSize: PAGE_SIZE,
      })
      setItems(result.items)
      setPage(result.page)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q, page])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGrow}>
          <SearchField
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="搜索用户 / 模块 / 任务 ID"
            aria-label="搜索任务"
          />
        </div>
        <IconButton
          icon={Refresh}
          aria-label="刷新"
          iconSize={16}
          disabled={loading}
          onClick={() => void load()}
        />
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>任务队列</h2>
          <span className={styles.cellMeta}>
            {loading ? '加载中…' : `${items.length} 条`}
          </span>
        </div>
        {loading ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无任务</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>序号</th>
                  <th>用户</th>
                  <th>模块</th>
                  <th>消耗</th>
                  <th>进度</th>
                  <th>更新</th>
                  <th>状态</th>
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
                          {j.module}/{j.feature}
                        </span>
                      </div>
                    </td>
                    <td className={styles.mono}>{j.costPoints}</td>
                    <td className={styles.mono}>{j.progress}%</td>
                    <td className={styles.cellMeta}>
                      {formatDateTime(j.updatedAt)}
                    </td>
                    <td>
                      <Badge tone={statusTone(j.status)}>{j.status}</Badge>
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
        )}
      </div>

      <AdminJobDrawer
        jobId={selectedId}
        onClose={() => setSelectedId(null)}
      />
    </div>
  )
}
