import { useCallback, useEffect, useState } from 'react'
import type { AdminSystemStatus } from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { fetchAdminSystemStatus } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import { SystemBoard } from './SystemBoard'
import { WorkloadPanel } from './WorkloadPanel'
import styles from './admin.module.css'

const POLL_MS = 2_000

export function SystemPage() {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const [data, setData] = useState<AdminSystemStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(
    async (quiet: boolean) => {
      if (!quiet) setLoading(true)
      try {
        const token = requireToken()
        setData(await fetchAdminSystemStatus(token))
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        if (!quiet) setLoading(false)
      }
    },
    [requireToken, onError],
  )

  useEffect(() => {
    void load(false)
    const timer = window.setInterval(() => {
      void load(true)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const checked = data == null ? null : formatDateTime(data.checkedAt)

  return (
    <div>
      <div className={styles.pageHead}>
        <p className={styles.topbarDesc}>
          {checked ? `最近检查 ${checked}` : '并发、连接与走势'}
        </p>
        <div className={styles.pageActions}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading}
            onClick={() => void load(false)}
          />
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {loading && !data ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : data ? (
        <>
          <SystemBoard status={data} />
          {data.workload ? (
            <div style={{ marginTop: 14 }}>
              <WorkloadPanel workload={data.workload} tasksOnly />
            </div>
          ) : null}
        </>
      ) : null}

      <div className={styles.quickLinks} style={{ marginTop: 14 }}>
        <button
          type="button"
          className={styles.quickLink}
          onClick={() => void navigate('/admin/channels')}
        >
          <span className={styles.quickLinkTitle}>渠道管理</span>
          <span className={styles.quickLinkMeta}>查看上游渠道连通性</span>
        </button>
      </div>
    </div>
  )
}
