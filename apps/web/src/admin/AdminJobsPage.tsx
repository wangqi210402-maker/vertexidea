import { useCallback, useEffect, useState } from 'react'
import type { Job } from '@vertexidea/shared'
import { Badge, IconButton, Refresh, SearchField } from '@vertexidea/ui'
import { fetchAdminJobs } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

function statusTone(
  status: Job['status'],
): 'ok' | 'warn' | 'danger' | 'accent' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed' || status === 'cancelled') return 'danger'
  if (status === 'running' || status === 'partial') return 'accent'
  if (status === 'queued') return 'warn'
  return 'neutral'
}

export function AdminJobsPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<Job[]>([])
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAdminJobs(token, { q, pageSize: 50 })
      setItems(page.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGrow}>
          <SearchField
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索任务 ID / 模块"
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
                  <th>任务</th>
                  <th>模块</th>
                  <th>消耗</th>
                  <th>进度</th>
                  <th>更新</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {items.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <span className={styles.mono}>{j.id}</span>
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
                      {j.updatedAt.replace('T', ' ').slice(0, 16)}
                    </td>
                    <td>
                      <Badge tone={statusTone(j.status)}>{j.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
