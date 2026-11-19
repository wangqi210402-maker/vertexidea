import { useEffect, useState } from 'react'
import {
  accountLabel,
  jobPlaceLabel,
  jobTimelineStepLabelZh,
  type AdminJobDetail,
  type AdminJobRow,
  type JobTimelineEvent,
} from '@vertexidea/shared'
import { Badge, Drawer } from '@vertexidea/ui'
import { fetchAdminJobDetail } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import styles from './admin.module.css'

const POLL_MS = 2500

function statusTone(
  status: AdminJobRow['status'],
): 'ok' | 'warn' | 'danger' | 'accent' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed' || status === 'cancelled') return 'danger'
  if (status === 'running' || status === 'partial') return 'accent'
  if (status === 'queued') return 'warn'
  return 'neutral'
}

function isOpenStatus(status: AdminJobRow['status']): boolean {
  return status === 'queued' || status === 'running' || status === 'partial'
}

function eventState(
  events: JobTimelineEvent[],
  index: number,
): 'done' | 'current' | 'pending' {
  const ev = events[index]!
  if (ev.phase === 'failed') return 'current'
  if (ev.phase === 'started') {
    const laterStarted = events
      .slice(index + 1)
      .some((e) => e.phase === 'started' || e.phase === 'succeeded')
    return laterStarted ? 'done' : 'current'
  }
  const lastSuccessIdx = (() => {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (events[i]!.phase === 'succeeded') return i
    }
    return -1
  })()
  if (index <= lastSuccessIdx) return 'done'
  if (index === lastSuccessIdx + 1) return 'current'
  return 'pending'
}

type Props = {
  jobId: string | null
  onClose: () => void
}

export function AdminJobDrawer({ jobId, onClose }: Props) {
  const { requireToken, onError } = useApiGuard()
  const [detail, setDetail] = useState<AdminJobDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!jobId) {
      setDetail(null)
      setError(null)
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const load = async (silent: boolean) => {
      if (!silent) setLoading(true)
      try {
        const token = requireToken()
        const next = await fetchAdminJobDetail(token, jobId)
        if (cancelled) return
        setDetail(next)
        setError(null)
        if (isOpenStatus(next.status)) {
          timer = setTimeout(() => {
            void load(true)
          }, POLL_MS)
        }
      } catch (err) {
        if (cancelled) return
        setError(onError(err))
        timer = setTimeout(() => {
          void load(true)
        }, POLL_MS)
      } finally {
        if (!cancelled && !silent) setLoading(false)
      }
    }

    void load(false)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [jobId, requireToken, onError])

  const open = jobId != null
  const timeline = detail?.timeline ?? []

  return (
    <Drawer
      open={open}
      title={detail ? jobPlaceLabel(detail.module, detail.feature) : '任务详情'}
      description={detail ? detail.id : jobId ?? undefined}
      onClose={onClose}
    >
      {loading && !detail ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : null}
      {error ? <p className={styles.errorText}>{error}</p> : null}
      {detail ? (
        <div className={styles.drawerStack}>
          <div className={styles.drawerBadges}>
            <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
            <Badge tone="neutral">{detail.progress}%</Badge>
            {timeline.some((e) => e.synthetic) ? (
              <Badge tone="warn">合成时间线</Badge>
            ) : null}
          </div>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>元数据</h3>
            <dl className={styles.userKv}>
              <dt>任务 ID</dt>
              <dd className={styles.mono}>{detail.id}</dd>
              <dt>用户</dt>
              <dd>
                {detail.userDisplayName}
                <span className={styles.cellMeta}>
                  {' '}
                  ·{' '}
                  {accountLabel({
                    phoneMasked: detail.userPhoneMasked,
                    email: detail.userEmail,
                  })}
                </span>
              </dd>
              <dt>用户 ID</dt>
              <dd className={styles.mono}>{detail.userId}</dd>
              <dt>组织 / 项目</dt>
              <dd className={styles.mono}>
                {detail.orgId} / {detail.projectId}
              </dd>
              <dt>模块</dt>
              <dd>
                {jobPlaceLabel(detail.module, detail.feature)}
              </dd>
              <dt>角色</dt>
              <dd>
                {detail.role}
                {detail.parentId ? (
                  <span className={styles.cellMeta}> · parent {detail.parentId}</span>
                ) : null}
              </dd>
              <dt>积分</dt>
              <dd className={styles.mono}>{detail.costPoints}</dd>
              <dt>渠道</dt>
              <dd className={styles.mono}>
                {detail.providerKey ?? '—'}
                {detail.providerRef ? (
                  <span className={styles.cellMeta}> · {detail.providerRef}</span>
                ) : null}
              </dd>
              <dt>创建</dt>
              <dd className={styles.cellMeta}>{formatDateTime(detail.createdAt)}</dd>
              <dt>更新</dt>
              <dd className={styles.cellMeta}>{formatDateTime(detail.updatedAt)}</dd>
              {detail.errorMessage ? (
                <>
                  <dt>错误</dt>
                  <dd className={styles.errorText}>{detail.errorMessage}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>执行时间线</h3>
            {timeline.length === 0 ? (
              <p className={styles.drawerHint}>暂无步骤</p>
            ) : (
              <ol className={styles.timeline}>
                {timeline.map((ev, index) => {
                  const state = eventState(timeline, index)
                  return (
                    <li
                      key={ev.id}
                      className={
                        state === 'current'
                          ? styles.timelineItemCurrent
                          : state === 'done'
                            ? styles.timelineItemDone
                            : styles.timelineItemPending
                      }
                    >
                      <div className={styles.timelineHead}>
                        <span className={styles.timelineStep}>
                          {jobTimelineStepLabelZh(String(ev.step))}
                        </span>
                        <span className={styles.timelineMeta}>
                          {ev.phase}
                          {ev.synthetic ? ' · 合成' : ''}
                        </span>
                      </div>
                      {ev.message ? (
                        <p className={styles.timelineMsg}>{ev.message}</p>
                      ) : null}
                      <p className={styles.timelineMeta}>
                        {formatDateTime(ev.at)}
                        {ev.channelId || ev.modelKey
                          ? ` · ${[ev.channelId, ev.modelKey].filter(Boolean).join('/')}`
                          : ''}
                      </p>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>输入</h3>
            <pre className={styles.jsonBlock}>
              {JSON.stringify(detail.input ?? {}, null, 2)}
            </pre>
          </section>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              产出 ({detail.outputs?.length ?? 0})
            </h3>
            <pre className={styles.jsonBlock}>
              {JSON.stringify(detail.outputs ?? [], null, 2)}
            </pre>
          </section>
        </div>
      ) : null}
    </Drawer>
  )
}
