import { Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  accountLabel,
  jobPlaceLabel,
  jobTimelineStepLabelZh,
  type AdminJobDetail,
  type AdminJobRow,
  type JobTimelineEvent,
} from '@vertexidea/shared'
import { Badge, Dialog } from '@vertexidea/ui'
import { extractJobDetailRefs } from '../modules/jobs/jobDetailRefs'
import { fetchAdminJobDetail } from '../api/admin'
import { useApiGuard } from '../hooks/useApiGuard'
import { formatDateTime } from '../lib/datetime'
import { liveStatusLabel, liveStatusTone, taskRoleLabel } from './live-task'
import styles from './admin.module.css'

const POLL_MS = 2500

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

const SUBMISSION_LABELS: Record<string, string> = {
  userPrompt: '提示词',
  prompt: '提示词',
  note: '备注',
  hemNote: '下摆',
  resolution: '清晰度',
  count: '张数',
  rounds: '次数',
  aspectRatio: '比例',
  aspect: '画幅',
  ratio: '比例',
  duration: '时长',
  region: '人种',
  age: '年龄',
  hairStyle: '发型',
  body: '身材',
  name: '名称',
  swapMode: '替换方式',
}

function submissionLines(input: unknown): Array<{ label: string; value: string }> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return []
  const lines: Array<{ label: string; value: string }> = []
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    const label = SUBMISSION_LABELS[key]
    if (!label) continue
    if (raw == null || raw === '') continue
    const value = typeof raw === 'string' ? raw.trim() : String(raw)
    if (!value) continue
    lines.push({ label, value })
  }
  return lines
}

function timelineShouldOpen(status: string, events: JobTimelineEvent[]): boolean {
  return status === 'failed' || events.some((event) => event.phase === 'failed')
}

function timelineDetail(detail: JobTimelineEvent['detail']): Record<string, unknown> | null {
  if (!detail) return null
  const keys = Object.keys(detail)
  if (keys.length === 0) return null
  if (keys.length === 1 && keys[0] === 'progress') return null
  return detail
}

function payloadText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function payloadRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function TimelinePayload({ detail }: { detail: Record<string, unknown> }) {
  const stills = Array.isArray(detail.stills) ? detail.stills : []
  const prompt = payloadText(detail.prompt)
  const request = payloadRecord(detail.request) ?? payloadRecord(detail.body)
  const requestPrompt = payloadText(request?.prompt)
  const messages = Array.isArray(request?.messages) ? request.messages : []
  const path = payloadText(detail.path)
  return (
    <div className={styles.timelinePayload}>
      {stills.map((still, index) => {
        const row = payloadRecord(still)
        const text = payloadText(row?.prompt)
        if (!row || !text) return null
        const title = [payloadText(row.label), payloadText(row.poseName)]
          .filter(Boolean)
          .join(' · ')
        return (
          <div key={`${title}-${index}`}>
            {title ? <p className={styles.timelinePayloadLabel}>{title}</p> : null}
            <p className={styles.timelinePrompt}>{text}</p>
          </div>
        )
      })}
      {prompt ? (
        <div>
          <p className={styles.timelinePayloadLabel}>提示词</p>
          <p className={styles.timelinePrompt}>{prompt}</p>
        </div>
      ) : null}
      {requestPrompt && requestPrompt !== prompt ? (
        <div>
          <p className={styles.timelinePayloadLabel}>发给上游的提示词</p>
          <p className={styles.timelinePrompt}>{requestPrompt}</p>
        </div>
      ) : null}
      {messages.map((message, index) => {
        const row = payloadRecord(message)
        const text = payloadText(row?.content)
        if (!text) return null
        const role = payloadText(row?.role) ?? 'message'
        return (
          <div key={`${role}-${index}`}>
            <p className={styles.timelinePayloadLabel}>{role}</p>
            <p className={styles.timelinePrompt}>{text}</p>
          </div>
        )
      })}
      {path ? <p className={styles.timelinePayloadLabel}>{path}</p> : null}
      <pre className={styles.timelineSend}>{JSON.stringify(detail, null, 2)}</pre>
    </div>
  )
}

function frameSrc(thumbUrl?: string | null, url?: string | null): string | null {
  const thumb = thumbUrl?.trim()
  if (thumb) return thumb
  const full = url?.trim()
  return full || null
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
  const uploads = detail
    ? extractJobDetailRefs(detail.module, detail.feature, detail.input)
    : []
  const notes = detail ? submissionLines(detail.input) : []
  const outputs = detail?.outputs ?? []
  const timelineRef = useRef<HTMLDetailsElement>(null)
  const revealTimeline = detail ? timelineShouldOpen(detail.status, timeline) : false

  useEffect(() => {
    if (timelineRef.current) timelineRef.current.open = revealTimeline
  }, [jobId, revealTimeline])

  // Portal past AppShell overflow/sidebar stacking: shared Dialog is
  // position:fixed without its own portal (same pattern as AssetsPage).
  return createPortal(
    <Dialog
      open={open}
      size="lg"
      className={styles.jobDialog}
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
            <Badge tone={liveStatusTone(detail.status)}>
              {liveStatusLabel(detail.status)}
            </Badge>
            <Badge tone="neutral">{detail.progress}%</Badge>
            {timeline.some((e) => e.synthetic) ? (
              <Badge tone="warn">合成时间线</Badge>
            ) : null}
          </div>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>上传内容</h3>
            {notes.length > 0 ? (
              <dl className={styles.userKv}>
                {notes.map((line, index) => (
                  <Fragment key={`${line.label}-${index}`}>
                    <dt>{line.label}</dt>
                    <dd>{line.value}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : null}
            {uploads.length > 0 ? (
              <div className={styles.mediaGrid}>
                {uploads.map((item, index) => {
                  const src = frameSrc(item.thumbUrl, item.url)
                  return (
                    <figure key={`${item.label}-${index}`} className={styles.mediaCard}>
                      <div className={styles.mediaFrame}>
                        {src && item.kind === 'video' ? (
                          <video src={src} controls preload="metadata" />
                        ) : src ? (
                          <img src={src} alt={item.label} />
                        ) : (
                          <span className={styles.mediaEmpty}>无预览</span>
                        )}
                      </div>
                      <figcaption className={styles.mediaCaption}>{item.label}</figcaption>
                    </figure>
                  )
                })}
              </div>
            ) : notes.length === 0 ? (
              <p className={styles.drawerHint}>这次没有上传内容</p>
            ) : null}
          </section>

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>
              返回素材 ({outputs.length})
            </h3>
            {outputs.length === 0 ? (
              <p className={styles.drawerHint}>还没有返回素材</p>
            ) : (
              <div className={styles.mediaGrid}>
                {outputs.map((item, index) => {
                  const src = frameSrc(item.thumbUrl, item.url)
                  const label =
                    typeof item.meta?.label === 'string' && item.meta.label.trim()
                      ? item.meta.label.trim()
                      : item.kind === 'video'
                        ? '视频'
                        : `素材 ${index + 1}`
                  return (
                    <figure key={item.id || index} className={styles.mediaCard}>
                      {item.kind === 'video' ? (
                        <div className={styles.mediaFrame}>
                          {item.url || src ? (
                            <video src={item.url || src || undefined} controls preload="metadata" />
                          ) : (
                            <span className={styles.mediaEmpty}>无预览</span>
                          )}
                        </div>
                      ) : (
                        <a
                          className={styles.mediaFrame}
                          href={item.url || src || undefined}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {src ? (
                            <img src={src} alt={label} />
                          ) : (
                            <span className={styles.mediaEmpty}>无预览</span>
                          )}
                        </a>
                      )}
                      <figcaption className={styles.mediaCaption}>{label}</figcaption>
                    </figure>
                  )
                })}
              </div>
            )}
          </section>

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
                {taskRoleLabel(detail.role, detail.parentId)}
                {detail.parentId ? (
                  <span className={styles.cellMeta}> · 属于 {detail.parentId}</span>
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

          <details ref={timelineRef} className={styles.timelineFold}>
            <summary className={styles.drawerSectionTitle}>执行时间线</summary>
            {timeline.length === 0 ? (
              <p className={styles.drawerHint}>暂无步骤</p>
            ) : (
              <ol className={styles.timeline}>
                {timeline.map((ev, index) => {
                  const state = eventState(timeline, index)
                  const sent = timelineDetail(ev.detail)
                  const failed = ev.phase === 'failed'
                  return (
                    <li
                      key={ev.id}
                      className={
                        failed
                          ? styles.timelineItemFailed
                          : state === 'current'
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
                        <p className={failed ? styles.errorText : styles.timelineMsg}>
                          {ev.message}
                        </p>
                      ) : null}
                      <p className={styles.timelineMeta}>
                        {formatDateTime(ev.at)}
                        {ev.channelId || ev.modelKey
                          ? ` · ${[ev.channelId, ev.modelKey].filter(Boolean).join('/')}`
                          : ''}
                      </p>
                      {sent ? <TimelinePayload detail={sent} /> : null}
                    </li>
                  )
                })}
              </ol>
            )}
          </details>

        </div>
      ) : null}
    </Dialog>,
    document.body,
  )
}
