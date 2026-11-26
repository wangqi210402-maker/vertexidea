import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  jobCardTitle,
  type NotificationKind,
  type WorkbenchSummary,
} from '@vertexidea/shared'
import {
  ArrowRight,
  Badge,
  Bell,
  Button,
  Clock,
  Folder,
  HelpCircle,
  IconButton,
  Image,
  List,
  Package,
  Page,
  Refresh,
  type ShoreIcon,
  Sparkles,
  Video,
  Zap,
} from '@vertexidea/ui'
import { markAllNotificationsRead, fetchWorkbenchSummary } from '../../api/workbench'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDateTimeShort } from '../../lib/datetime'
import type { ModulePageProps } from '../../registry'
import { openReplicaApp, replicaOrigin } from '../../replica-app'
import styles from './workbench.module.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: WorkbenchSummary }

const KIND_LABEL: Record<NotificationKind, string> = {
  job: '任务',
  system: '系统',
  billing: '账单',
  product: '产品',
  other: '通知',
}

const JOB_STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  running: '进行中',
  partial: '部分完成',
}

function startOfLocalDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
}

function recentDayWord(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const day = startOfLocalDay(date)
  const today = startOfLocalDay(now)
  if (day === today) return '今天'
  if (day === today - 86_400_000) return '昨天'
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function formatRecentWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const word = recentDayWord(iso)
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return word ? `${word} ${clock}` : ''
}

function recentSpanLabel(items: { createdAt: string }[]): string {
  const words = new Set(items.map((item) => recentDayWord(item.createdAt)).filter(Boolean))
  const day = words.size === 1 ? [...words][0] : '最近'
  return `${day} · ${items.length} 张`
}

function capIcon(moduleId: string): ShoreIcon {
  switch (moduleId) {
    case 'imagegen':
      return Image
    case 'videogen':
      return Video
    case 'replicate':
      return Package
    case 'assets':
      return Folder
    default:
      return Sparkles
  }
}

function statIcon(id: string): ShoreIcon {
  if (id.includes('point')) return Zap
  if (id.includes('asset')) return Folder
  if (id.includes('job')) return List
  if (id.includes('success')) return Clock
  return Sparkles
}

function jobIcon(module: string): ShoreIcon {
  return module === 'videogen' ? Video : Image
}

export default function WorkbenchPage(_props: ModulePageProps) {
  const navigate = useNavigate()
  const { requireToken, onError } = useApiGuard()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [openNoticeId, setOpenNoticeId] = useState<string | null>(null)
  const [markPending, setMarkPending] = useState(false)
  const [markError, setMarkError] = useState<string | null>(null)
  const noticeListId = useId()

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const token = requireToken()
      const data = await fetchWorkbenchSummary(token)
      setState({ status: 'ready', data })
    } catch (err) {
      setState({ status: 'error', message: onError(err) })
    }
  }, [requireToken, onError])

  useEffect(() => {
    void load()
  }, [load])

  const onMarkAllRead = async () => {
    if (state.status !== 'ready') return
    setMarkPending(true)
    setMarkError(null)
    try {
      const token = requireToken()
      const key = crypto.randomUUID()
      const result = await markAllNotificationsRead(token, key)
      setState({
        status: 'ready',
        data: {
          ...state.data,
          notifications: state.data.notifications.map((n) => ({
            ...n,
            read: true,
          })),
          unreadNotificationCount: result.unreadCount,
        },
      })
    } catch (err) {
      setMarkError(onError(err))
    } finally {
      setMarkPending(false)
    }
  }

  if (state.status === 'loading') {
    return (
      <Page title="工作台" description="加载摘要…">
        <div className={styles.stateBlock} role="status">
          <div className={styles.skeletonHero} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
        </div>
      </Page>
    )
  }

  if (state.status === 'error') {
    return (
      <Page title="工作台" description="摘要不可用">
        <div className={styles.stateBlock}>
          <p>{state.message}</p>
          <Button variant="primary" onClick={() => void load()}>
            重试
          </Button>
        </div>
      </Page>
    )
  }

  const { data } = state
  const heroShots = data.recentGenerations.slice(0, 3)
  const helpGuide = data.guides[0]

  return (
    <Page
      className={styles.page}
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <IconButton icon={Refresh} aria-label="刷新工作台" onClick={() => void load()} />
      }
    >
      <section className={`${styles.hero} shore-enter`}>
        <div className={styles.heroCopy}>
          <span className={styles.heroTag}>{data.greeting}</span>
          <h1 className={styles.heroTitle}>{data.heroTitle}</h1>
          <p className={styles.heroSubtitle}>{data.heroSubtitle}</p>
          <div className={styles.ctaRow}>
            <Link className={styles.primaryCta} to={data.primaryCta.href}>
              <Image size={16} aria-hidden />
              <span>{data.primaryCta.label}</span>
            </Link>
            <Link className={styles.secondaryCta} to="/videogen">
              <Video size={16} aria-hidden />
              <span>生成视频</span>
            </Link>
            <a className={styles.secondaryCta} href={`${replicaOrigin()}/projects`} onClick={(event) => {
              event.preventDefault()
              openReplicaApp()
            }}>
              <Package size={16} aria-hidden />
              <span>详情页复刻</span>
            </a>
          </div>
        </div>
        <div className={styles.heroArt} aria-hidden={heroShots.length === 0}>
          {heroShots.length === 0 ? (
            <div className={styles.heroEmpty}>暂无预览</div>
          ) : (
            heroShots.map((item, i) => (
              <div key={item.id} className={styles.heroShot} data-i={i}>
                {item.thumbUrl ? (
                  <img src={item.thumbUrl} alt="" />
                ) : (
                  <span>{item.kind}</span>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      <section className={`${styles.caps} shore-enter shore-enter-delay-1`}>
        {data.capabilities.length === 0 ? (
          <p className={styles.empty}>暂无能力入口</p>
        ) : (
          data.capabilities.map((cap) => {
            const Icon = capIcon(cap.moduleId)
            return (
              <Link key={cap.id} className={styles.cap} to={cap.href}>
                <span className={styles.capIco}>
                  <Icon size={18} aria-hidden />
                </span>
                <strong className={styles.capTitle}>{cap.title}</strong>
                <em className={styles.capDesc}>{cap.description}</em>
                <span className={styles.capMore}>
                  去看看
                  <ArrowRight size={12} aria-hidden />
                </span>
                <Badge tone={cap.status === 'live' ? 'ok' : 'neutral'} className={styles.capBadge}>
                  {cap.status === 'live' ? '可用' : '预览'}
                </Badge>
              </Link>
            )
          })
        )}
      </section>

      <section className={`${styles.statRow} shore-enter shore-enter-delay-2`}>
        {data.stats.length === 0 ? (
          <p className={styles.empty}>暂无统计</p>
        ) : (
          data.stats.map((stat) => {
            const Icon = statIcon(stat.id)
            return (
              <div key={stat.id} className={styles.stat}>
                <span className={styles.statIco}>
                  <Icon size={18} aria-hidden />
                </span>
                <span className={styles.statLabel}>{stat.label}</span>
                <b className={styles.statValue}>
                  {stat.value.toLocaleString('zh-CN')}
                  {stat.unit ? <span className={styles.unit}>{stat.unit}</span> : null}
                </b>
              </div>
            )
          })
        )}
      </section>

      <div className={`${styles.cols} shore-enter shore-enter-delay-3`}>
        <div className={styles.mainCol}>
          <section className={styles.panel}>
            <header className={styles.panelHead}>
              <h2 className={styles.panelTitle}>进行中的任务</h2>
              <Link className={styles.panelLink} to="/jobs">
                全部任务
                <ArrowRight size={12} aria-hidden />
              </Link>
            </header>
            <div className={styles.panelBody}>
              {data.activeJobs.length === 0 ? (
                <p className={styles.empty}>当前没有进行中的任务</p>
              ) : (
                <ul className={styles.jobList}>
                  {data.activeJobs.map((job) => {
                    const Icon = jobIcon(job.module)
                    const pct = Math.min(100, Math.max(0, job.progress))
                    return (
                      <li key={job.id}>
                        <button
                          type="button"
                          className={styles.jobRow}
                          onClick={() => navigate('/jobs')}
                        >
                          <span className={styles.jobIco}>
                            <Icon size={16} aria-hidden />
                          </span>
                          <div className={styles.jobMain}>
                            <strong>
                              {jobCardTitle({
                                module: job.module,
                                feature: job.feature,
                                input: job.input,
                              })}
                            </strong>
                            <span>
                              {JOB_STATUS_LABEL[job.status] ?? job.status} · {job.costPoints} 积分
                            </span>
                          </div>
                          <div className={styles.jobProg} aria-hidden>
                            <i style={{ width: `${pct}%` }} />
                          </div>
                          <span className={styles.jobPct}>{pct}%</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className={styles.panel}>
            <header className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                最近生成
                {data.recentGenerations.length > 0 ? (
                  <span className={styles.panelCount}>
                    {recentSpanLabel(data.recentGenerations)}
                  </span>
                ) : null}
              </h2>
              <Link className={styles.panelLink} to="/assets">
                进入素材库
                <ArrowRight size={12} aria-hidden />
              </Link>
            </header>
            <div className={styles.panelBody}>
              {data.recentGenerations.length === 0 ? (
                <p className={styles.empty}>暂无最近素材</p>
              ) : (
                <div className={styles.miniGrid}>
                  {data.recentGenerations.map((item) => {
                    const when = formatRecentWhen(item.createdAt)
                    const tip = when ? `${item.title} · ${when}` : item.title
                    const inner = (
                      <>
                        <div className={styles.miniThumb}>
                          {item.thumbUrl ? (
                            <img src={item.thumbUrl} alt="" />
                          ) : (
                            <span>{item.kind}</span>
                          )}
                          {item.kind === 'video' ? (
                            <span className={styles.miniKind}>
                              <Video size={12} aria-hidden />
                            </span>
                          ) : null}
                        </div>
                        <span className={styles.miniTitle}>{item.title}</span>
                        {when ? (
                          <span className={styles.miniTime}>{when}</span>
                        ) : null}
                      </>
                    )
                    return item.href ? (
                      <Link
                        key={item.id}
                        className={styles.mini}
                        to={item.href}
                        title={tip}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div key={item.id} className={styles.mini} title={tip}>
                        {inner}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className={styles.sideCol}>
          <section className={styles.panel}>
            <header className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                <Bell size={14} aria-hidden />
                官方通知
                {data.unreadNotificationCount > 0 ? (
                  <Badge tone="accent" className={styles.inlineBadge}>
                    {data.unreadNotificationCount}
                  </Badge>
                ) : null}
              </h2>
              <Button
                size="sm"
                variant="ghost"
                disabled={markPending || data.unreadNotificationCount === 0}
                onClick={() => void onMarkAllRead()}
              >
                {markPending ? '标记中…' : '全部已读'}
              </Button>
            </header>
            <div className={styles.panelBody} id={noticeListId}>
              {markError ? <p className={styles.errorText}>{markError}</p> : null}
              {data.notifications.length === 0 ? (
                <p className={styles.empty}>暂无通知</p>
              ) : (
                <ul className={styles.noticeList}>
                  {data.notifications.map((n) => {
                    const open = openNoticeId === n.id
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          className={styles.notice}
                          data-unread={!n.read || undefined}
                          data-open={open || undefined}
                          aria-expanded={open}
                          onClick={() =>
                            setOpenNoticeId((cur) => (cur === n.id ? null : n.id))
                          }
                        >
                          <span className={styles.noticeTag} data-kind={n.kind}>
                            {KIND_LABEL[n.kind]}
                          </span>
                          <strong>{n.title}</strong>
                          <em>
                            {formatDateTimeShort(n.createdAt)}
                            {!n.read ? ' · 未读' : ''}
                          </em>
                          {open ? <p>{n.body}</p> : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            <footer className={styles.panelFoot}>
              <Link className={styles.panelLink} to="/jobs">
                查看相关任务
                <ArrowRight size={12} aria-hidden />
              </Link>
            </footer>
          </section>

          <section className={styles.panel}>
            <header className={styles.panelHead}>
              <h2 className={styles.panelTitle}>
                <HelpCircle size={14} aria-hidden />
                不会用？
              </h2>
            </header>
            <div className={styles.panelBody}>
              {data.guides.length === 0 ? (
                <p className={styles.empty}>暂无指南</p>
              ) : (
                <>
                  <p className={styles.helpTxt}>
                    {helpGuide?.body ??
                      '第一次用建议按这个顺序：详情页复刻 → 生图套图 → 素材库挑图下载。'}
                  </p>
                  <ul className={styles.guideList}>
                    {data.guides.map((g) => (
                      <li key={g.id}>
                        {g.href ? (
                          <Link className={styles.guideLink} to={g.href}>
                            <strong>{g.title}</strong>
                            <span>{g.body}</span>
                          </Link>
                        ) : (
                          <div className={styles.guideLink}>
                            <strong>{g.title}</strong>
                            <span>{g.body}</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {helpGuide?.href ? (
                    <Link className={styles.helpCta} to={helpGuide.href}>
                      <HelpCircle size={14} aria-hidden />
                      <span>查看使用说明</span>
                    </Link>
                  ) : (
                    <Link className={styles.helpCta} to="/help">
                      <HelpCircle size={14} aria-hidden />
                      <span>查看使用说明</span>
                    </Link>
                  )}
                </>
              )}
            </div>
          </section>
        </aside>
      </div>
    </Page>
  )
}
