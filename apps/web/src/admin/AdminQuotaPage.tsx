import { useCallback, useEffect, useMemo, useState } from 'react'
import { accountLabel, type AdminOverview, type AdminUserRow } from '@vertexidea/shared'
import { IconButton, Refresh, Stat } from '@vertexidea/ui'
import { fetchAdminOverview, fetchAdminUsers } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDate } from '../lib/datetime'
import styles from './admin.module.css'

export function AdminQuotaPage() {
  const { requireToken, onError } = useApiGuard()
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const [page, ov] = await Promise.all([
        fetchAdminUsers(token, { pageSize: 50 }),
        fetchAdminOverview(token),
      ])
      setUsers(page.items)
      setOverview(ov)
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

  const totals = useMemo(() => {
    const points = users.reduce((sum, u) => sum + u.pointsBalance, 0)
    const image = users.reduce((sum, u) => sum + u.concurrencyImage, 0)
    const video = users.reduce((sum, u) => sum + u.concurrencyVideo, 0)
    const suspended = users.filter((u) => u.status === 'suspended').length
    return { points, image, video, suspended }
  }, [users])

  const ranked = useMemo(
    () => [...users].sort((a, b) => b.pointsBalance - a.pointsBalance),
    [users],
  )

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

      {loading ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : (
        <>
          <div className={styles.stats}>
            <Stat
              label="积分池合计"
              value={totals.points.toLocaleString('zh-CN')}
              hint="全站用户余额汇总"
            />
            <Stat
              label="图片并发池"
              value={totals.image.toLocaleString('zh-CN')}
              hint="各账号 concurrencyImage 之和"
            />
            <Stat
              label="视频并发池"
              value={totals.video.toLocaleString('zh-CN')}
              hint="各账号 concurrencyVideo 之和"
            />
            <Stat
              label="流水条数"
              value={(overview?.ledgerEntryCount ?? 0).toLocaleString('zh-CN')}
              hint={
                totals.suspended > 0
                  ? `${totals.suspended} 个停用账号`
                  : '无停用账号'
              }
            />
          </div>

          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>账号配额</h2>
              <span className={styles.cellMeta}>{ranked.length} 账号</span>
            </div>
            {ranked.length === 0 ? (
              <p className={styles.empty}>暂无用户</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>用户</th>
                      <th>套餐</th>
                      <th>积分余额</th>
                      <th>图片并发</th>
                      <th>视频并发</th>
                      <th>到期</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className={styles.cellMain}>
                            <span className={styles.cellTitle}>
                              {u.displayName}
                            </span>
                            <span className={styles.cellMeta}>{accountLabel(u)}</span>
                          </div>
                        </td>
                        <td className={styles.cellMeta}>{u.planName}</td>
                        <td className={styles.mono}>
                          {u.pointsBalance.toLocaleString('zh-CN')}
                        </td>
                        <td className={styles.mono}>{u.concurrencyImage}</td>
                        <td className={styles.mono}>{u.concurrencyVideo}</td>
                        <td className={styles.cellMeta}>
                          {formatDate(u.planExpiresAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
