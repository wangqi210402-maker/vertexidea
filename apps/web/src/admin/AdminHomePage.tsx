import { useCallback, useEffect, useState } from 'react'
import type { AdminOverview } from '@vertexidea/shared'
import { IconButton, Refresh, Stat } from '@vertexidea/ui'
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
                  onClick={() => void navigate('/admin/ledger')}
                >
                  <span className={styles.quickLinkTitle}>积分流水</span>
                  <span className={styles.quickLinkMeta}>
                    {data.ledgerEntryCount} 条
                  </span>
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

        </>
      )}
    </div>
  )
}
