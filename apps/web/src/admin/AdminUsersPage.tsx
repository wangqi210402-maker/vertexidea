import { useCallback, useEffect, useState } from 'react'
import type { AdminUserRow } from '@vertexidea/shared'
import { Badge, Button, IconButton, Input, MoreHorizontal, Refresh, SearchField } from '@vertexidea/ui'
import {
  fetchAdminReferralSettings,
  fetchAdminUsers,
  patchAdminReferralSettings,
} from '../api/admin'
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
  if (role === 'agent') return '代理'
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
  const [globalRate, setGlobalRate] = useState('10')
  const [rateBusy, setRateBusy] = useState(false)
  const [rateMsg, setRateMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const [page, settings] = await Promise.all([
        fetchAdminUsers(token, { q, pageSize: 50 }),
        fetchAdminReferralSettings(token),
      ])
      setItems(page.items)
      setGlobalRate(String(settings.ratePercent))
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
      <form
        className={styles.toolbar}
        onSubmit={(event) => {
          event.preventDefault()
          const parsed = Number(globalRate)
          if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
            setRateMsg('比例须为 0 到 100 的整数')
            return
          }
          setRateBusy(true)
          setRateMsg(null)
          void (async () => {
            try {
              const token = requireToken()
              const next = await patchAdminReferralSettings(
                token,
                { ratePercent: parsed },
                crypto.randomUUID(),
              )
              setGlobalRate(String(next.ratePercent))
              setRateMsg('已保存')
            } catch (err) {
              setRateMsg(onError(err))
            } finally {
              setRateBusy(false)
            }
          })()
        }}
      >
        <span className={styles.cellMeta}>全局邀请赠送比例</span>
        <Input
          aria-label="全局邀请赠送比例"
          inputMode="numeric"
          className={styles.rateInput}
          value={globalRate}
          onChange={(event) =>
            setGlobalRate(event.target.value.replace(/\D/g, '').slice(0, 3))
          }
        />
        <span className={styles.cellMeta}>%</span>
        <Button size="sm" type="submit" disabled={rateBusy}>
          {rateBusy ? '保存中…' : '保存'}
        </Button>
        {rateMsg ? <span className={styles.cellMeta}>{rateMsg}</span> : null}
      </form>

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
                      <Badge
                        tone={
                          u.role === 'admin'
                            ? 'accent'
                            : u.role === 'agent'
                              ? 'ok'
                              : 'neutral'
                        }
                      >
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
