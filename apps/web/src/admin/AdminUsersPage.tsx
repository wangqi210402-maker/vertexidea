import { useCallback, useEffect, useState } from 'react'
import type { AdminUserRow } from '@vertexidea/shared'
import { Badge, IconButton, MoreHorizontal, Refresh, SearchField } from '@vertexidea/ui'
import { fetchAdminUsers } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDate } from '../lib/datetime'
import { AdminUserDrawer } from './AdminUserDrawer'
import styles from './admin.module.css'

function contactLine(user: AdminUserRow): string {
  const parts = [user.phone, user.email].filter(
    (part): part is string => Boolean(part && part.trim()),
  )
  return parts.join(' · ') || '未绑定'
}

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
  const [selectedId, setSelectedId] = useState<string | null>(null)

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

  const selected = selectedId
    ? (items.find((u) => u.id === selectedId) ?? null)
    : null

  const onUserUpdated = (next: AdminUserRow) => {
    setItems((prev) => prev.map((u) => (u.id === next.id ? next : u)))
  }

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.toolbarGrow}>
          <SearchField
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索用户名 / 手机 / 邮箱"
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
                  <th className={styles.colActions}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>{u.displayName}</span>
                        <span className={styles.cellMeta}>
                          {contactLine(u)}
                        </span>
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
                          至 {formatDate(u.planExpiresAt)}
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
                    <td className={styles.colActions}>
                      <IconButton
                        icon={MoreHorizontal}
                        aria-label={`管理用户 ${u.displayName}`}
                        iconSize={16}
                        onClick={() => setSelectedId(u.id)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AdminUserDrawer
        user={selected}
        onClose={() => setSelectedId(null)}
        onUserUpdated={onUserUpdated}
      />
    </div>
  )
}
