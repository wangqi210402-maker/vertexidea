import { useCallback, useEffect, useState } from 'react'
import type { AdminOverview, AdminSystemStatus } from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { fetchAdminOverview, fetchAdminSystemStatus } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { OverviewBoard } from './OverviewBoard'
import { WorkloadPanel } from './WorkloadPanel'
import styles from './admin.module.css'

const POLL_MS = 2_000

export function AdminHomePage() {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const [data, setData] = useState<AdminOverview | null>(null)
  const [status, setStatus] = useState<AdminSystemStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (quiet: boolean) => {
    if (!quiet) setLoading(true)
    try {
      const token = requireToken()
      const [overviewResult, statusResult] = await Promise.allSettled([
        fetchAdminOverview(token),
        fetchAdminSystemStatus(token),
      ])
      if (overviewResult.status === 'fulfilled') {
        setData(overviewResult.value)
        setError(null)
      } else {
        setError(onError(overviewResult.reason))
      }
      if (statusResult.status === 'fulfilled') {
        setStatus(statusResult.value)
        setStatusError(null)
      } else {
        setStatusError(onError(statusResult.reason))
      }
    } catch (err) {
      setError(onError(err))
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [requireToken, onError])

  useEffect(() => {
    void load(false)
    const timer = window.setInterval(() => {
      void load(true)
    }, POLL_MS)
    return () => window.clearInterval(timer)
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
            onClick={() => void load(false)}
          />
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}
      {statusError ? <p className={styles.errorText}>{statusError}</p> : null}

      <OverviewBoard
        overview={data}
        status={status}
        loading={loading && !data && !status}
        onOpen={(path) => void navigate(path)}
      />

      {status?.workload ? (
        <div className={styles.overviewTasks}>
          <WorkloadPanel
            workload={status.workload}
            tasksOnly
            tasksAction={
              <button
                type="button"
                className={styles.textLink}
                onClick={() => void navigate('/admin/jobs')}
              >
                全部任务
              </button>
            }
          />
        </div>
      ) : null}
    </div>
  )
}
