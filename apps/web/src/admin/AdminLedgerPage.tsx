import { useCallback, useEffect, useState } from 'react'
import {
  formatPointsLedgerEntry,
  type PointsLedgerEntry,
} from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import { fetchAdminLedger } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import styles from './admin.module.css'

export function AdminLedgerPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<PointsLedgerEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAdminLedger(token, { pageSize: 50 })
      setItems(page.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <div className={styles.pageHead}>
        <div />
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
          <h2 className={styles.panelTitle}>全局流水</h2>
          <span className={styles.cellMeta}>
            {loading ? '加载中…' : `${items.length} 条`}
          </span>
        </div>
        {loading ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无流水</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>项目名称</th>
                  <th>扣费类目</th>
                  <th>变动</th>
                  <th>余额</th>
                  <th>关联任务</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const label = formatPointsLedgerEntry(row)
                  return (
                    <tr key={row.id}>
                      <td>
                        <span className={styles.cellTitle}>
                          {label.projectName}
                        </span>
                      </td>
                      <td className={styles.cellMeta}>{label.category}</td>
                      <td>
                        <span
                          className={
                            row.delta >= 0 ? styles.deltaPos : styles.deltaNeg
                          }
                        >
                          {row.delta > 0 ? '+' : ''}
                          {row.delta.toLocaleString('zh-CN')}
                        </span>
                      </td>
                      <td className={styles.mono}>
                        {row.balanceAfter.toLocaleString('zh-CN')}
                      </td>
                      <td className={styles.mono}>{row.jobId ?? '—'}</td>
                      <td className={styles.cellMeta}>
                        {formatDateTime(row.createdAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
