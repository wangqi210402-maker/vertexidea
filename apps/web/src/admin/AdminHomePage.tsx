import { useCallback, useEffect, useState } from 'react'
import type { AdminOverview } from '@vertexidea/shared'
import { Button, IconButton, Refresh, Stat } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { fetchAdminOverview } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

export function AdminHomePage() {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      setData(await fetchAdminOverview(token))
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

      {loading || !data ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : (
        <>
          <div className={styles.stats}>
            <Stat label="用户" value={data.userCount.toLocaleString('zh-CN')} />
            <Stat
              label="进行中任务"
              value={data.activeJobCount.toLocaleString('zh-CN')}
            />
            <Stat
              label="待审模板"
              value={data.pendingTemplateCount.toLocaleString('zh-CN')}
              hint={data.pendingTemplateCount > 0 ? '需要处理' : '队列清空'}
            />
            <Stat
              label="积分流水"
              value={data.ledgerEntryCount.toLocaleString('zh-CN')}
            />
          </div>

          <div className={styles.panel} style={{ marginBottom: 14 }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>快捷入口</h2>
            </div>
            <div className={styles.panelBody} style={{ padding: 12 }}>
              <div className={styles.quickLinks}>
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => void navigate('/admin/users')}
                >
                  <span className={styles.quickLinkTitle}>用户管理</span>
                  <span className={styles.quickLinkMeta}>
                    {data.userCount} 个账号
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => void navigate('/admin/quota')}
                >
                  <span className={styles.quickLinkTitle}>配额积分</span>
                  <span className={styles.quickLinkMeta}>余额与并发</span>
                </button>
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => void navigate('/admin/jobs')}
                >
                  <span className={styles.quickLinkTitle}>任务监管</span>
                  <span className={styles.quickLinkMeta}>
                    {data.activeJobCount} 进行中
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => void navigate('/admin/templates')}
                >
                  <span className={styles.quickLinkTitle}>模板审核</span>
                  <span className={styles.quickLinkMeta}>
                    {data.pendingTemplateCount} 待审
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>运营提示</h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void navigate('/admin/settings')}
              >
                查看设置
              </Button>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>权限边界</span>
                <span className={styles.settingHint}>
                  管理接口由 mock 校验 Bearer + admin 角色，前端不可作为权威
                </span>
              </div>
              <span className={styles.settingValue}>zero-trust</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>写操作</span>
                <span className={styles.settingHint}>
                  模板审核等变更必须携带 Idempotency-Key
                </span>
              </div>
              <span className={styles.settingValue}>required</span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
