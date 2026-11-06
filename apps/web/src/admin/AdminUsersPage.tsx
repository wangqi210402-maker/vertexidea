import { useCallback, useEffect, useState } from 'react'
import type { AdminUserRow } from '@vertexidea/shared'
import { Badge, IconButton, Refresh, SearchField } from '@vertexidea/ui'
import { fetchAdminUsers } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

function roleLabel(role: AdminUserRow['role']): string {
  if (role === 'admin') return '管理员'
  if (role === 'operator') return '运营'
  return '用户'
}

export function AdminUsersPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<AdminUserRow[]>([])
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAdminUsers(token, { q, pageSize: 50 })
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
            placeholder="搜索用户名 / 邮箱"
            aria-label="搜索用户"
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
          <h2 className={styles.panelTitle}>账号列表</h2>
          <span className={styles.cellMeta}>
            {loading ? '加载中…' : `${items.length} 条`}
          </span>
        </div>
        {loading ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无匹配用户</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>用户</th>
                  <th>角色</th>
                  <th>套餐</th>
                  <th>积分</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>{u.displayName}</span>
                        <span className={styles.cellMeta}>{u.email}</span>
                      </div>
                    </td>
                    <td>
                      <Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>
                        {roleLabel(u.role)}
                      </Badge>
                    </td>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>{u.planName}</span>
                        <span className={styles.cellMeta}>
                          至 {u.planExpiresAt.slice(0, 10)}
                        </span>
                      </div>
                    </td>
                    <td className={styles.mono}>
                      {u.pointsBalance.toLocaleString('zh-CN')}
                    </td>
                    <td>
                      <Badge tone={u.status === 'active' ? 'ok' : 'warn'}>
                        {u.status === 'active' ? '正常' : '停用'}
                      </Badge>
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
