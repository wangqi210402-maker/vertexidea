import { useCallback, useEffect, useState } from 'react'
import type { AdminTemplateRow } from '@vertexidea/shared'
import { Badge, Button, IconButton, Refresh } from '@vertexidea/ui'
import { fetchAdminTemplates, moderateTemplate } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import styles from './admin.module.css'

function moderationTone(
  m: AdminTemplateRow['moderation'],
): 'ok' | 'warn' | 'danger' {
  if (m === 'approved') return 'ok'
  if (m === 'rejected') return 'danger'
  return 'warn'
}

function moderationLabel(m: AdminTemplateRow['moderation']): string {
  if (m === 'approved') return '已通过'
  if (m === 'rejected') return '已驳回'
  return '待审'
}

export function AdminTemplatesPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<AdminTemplateRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAdminTemplates(token, { pageSize: 50 })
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

  const moderate = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id)
    try {
      const token = requireToken()
      const next = await moderateTemplate(
        token,
        id,
        { action },
        crypto.randomUUID(),
      )
      setItems((prev) => prev.map((t) => (t.id === id ? next : t)))
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusyId(null)
    }
  }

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
          <h2 className={styles.panelTitle}>模板投稿</h2>
          <span className={styles.cellMeta}>
            {loading ? '加载中…' : `${items.length} 条`}
          </span>
        </div>
        {loading ? (
          <p className={styles.stateBlock}>加载中…</p>
        ) : items.length === 0 ? (
          <p className={styles.empty}>暂无模板</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>模板</th>
                  <th>类型</th>
                  <th>归属</th>
                  <th>审核</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className={styles.cellMain}>
                        <span className={styles.cellTitle}>{t.title}</span>
                        <span className={styles.mono}>{t.id}</span>
                      </div>
                    </td>
                    <td className={styles.cellMeta}>{t.kind}</td>
                    <td className={styles.cellMeta}>
                      {t.moduleId}
                      {t.featureId ? `/${t.featureId}` : ''}
                    </td>
                    <td>
                      <Badge tone={moderationTone(t.moderation)}>
                        {moderationLabel(t.moderation)}
                      </Badge>
                    </td>
                    <td>
                      {t.moderation === 'pending' ? (
                        <div className={styles.rowActions}>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyId === t.id}
                            onClick={() => void moderate(t.id, 'approve')}
                          >
                            通过
                          </Button>
                          <Button
                            size="sm"
                            disabled={busyId === t.id}
                            onClick={() => void moderate(t.id, 'reject')}
                          >
                            驳回
                          </Button>
                        </div>
                      ) : (
                        <span className={styles.cellMeta}>—</span>
                      )}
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
