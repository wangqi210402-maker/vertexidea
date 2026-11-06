import { useCallback, useEffect, useState } from 'react'
import type { AdminOverview } from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import { fetchAdminOverview } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

export function AdminSettingsPage() {
  const { requireToken, onError } = useApiGuard()
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      setOverview(await fetchAdminOverview(token))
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

      {loading || !overview ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : (
        <div className={styles.grid2}>
          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>运行时</h2>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>API 前缀</span>
                <span className={styles.settingHint}>客户端仅消费 /api/v0</span>
              </div>
              <span className={styles.settingValue}>/api/v0</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>阶段</span>
                <span className={styles.settingHint}>apps/api · Postgres/Redis/MinIO</span>
              </div>
              <span className={styles.settingValue}>v0.0.0</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>鉴权</span>
                <span className={styles.settingHint}>Bearer + admin 角色</span>
              </div>
              <span className={styles.settingValue}>required</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>幂等写</span>
                <span className={styles.settingHint}>覆盖变更需 Idempotency-Key</span>
              </div>
              <span className={styles.settingValue}>enforced</span>
            </div>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>观测快照</h2>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>注册用户</span>
                <span className={styles.settingHint}>来自 overview API</span>
              </div>
              <span className={styles.settingValue}>
                {overview.userCount.toLocaleString('zh-CN')}
              </span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>活跃任务</span>
                <span className={styles.settingHint}>queued / running / partial</span>
              </div>
              <span className={styles.settingValue}>
                {overview.activeJobCount.toLocaleString('zh-CN')}
              </span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>待审模板</span>
                <span className={styles.settingHint}>社区投稿队列</span>
              </div>
              <span className={styles.settingValue}>
                {overview.pendingTemplateCount.toLocaleString('zh-CN')}
              </span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>积分流水</span>
                <span className={styles.settingHint}>全站 ledger 条数</span>
              </div>
              <span className={styles.settingValue}>
                {overview.ledgerEntryCount.toLocaleString('zh-CN')}
              </span>
            </div>
          </div>

          <div className={styles.panel} style={{ gridColumn: '1 / -1' }}>
            <div className={styles.panelHead}>
              <h2 className={styles.panelTitle}>策略说明</h2>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>配额权威</span>
                <span className={styles.settingHint}>
                  积分与并发由 mock/API 返回；工作台不得本地发明余额
                </span>
              </div>
              <span className={styles.settingValue}>server</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>密钥策略</span>
                <span className={styles.settingHint}>
                  不在 web / VITE_* 存放 provider 或服务端密钥
                </span>
              </div>
              <span className={styles.settingValue}>no-secrets</span>
            </div>
            <div className={styles.settingRow}>
              <div className={styles.settingLabel}>
                <span className={styles.settingName}>本页写能力</span>
                <span className={styles.settingHint}>
                  v0.0.0 设置页只读；变更走后续受控写接口
                </span>
              </div>
              <span className={styles.settingValue}>read-only</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
