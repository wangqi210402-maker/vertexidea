import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { fetchJobs } from '../../api/jobs'
import { subscribeUserEvents } from '../../api/realtime'
import { useAuth } from '../../auth/AuthContext'
import { getSessionToken } from '../../auth/session'
import {
  createAutoRecoverLoad,
  runWithBackoff,
} from '../../lib/auto-recover-load'
import { flyToJobsQueue } from './fly-to-queue'
import {
  acknowledgeBadge,
  emptyBadgeMemory,
  EXECUTING_JOB_STATUSES,
  presentQueueBadge,
  PROBLEM_JOB_STATUSES,
  reduceQueueBadge,
  type BadgeMemory,
  type QueueBadge,
} from './queue-badge'
import { readBadgePersisted, writeBadgePersisted } from './queue-badge-store'

type JobsQueueContextValue = {
  badge: QueueBadge
  /** Increments each time a job is submitted, so the queue button can point at itself. */
  submittedTick: number
  registerIcon: (el: HTMLButtonElement | null) => void
  /** Optimistic bump + fly animation; then refresh from API. */
  notifyJobCreated: (fromEl?: HTMLElement | null, count?: number) => void
  /** Drop the red reminder. Executing jobs keep their dark count. */
  acknowledge: () => void
  refresh: () => void
}

const JobsQueueContext = createContext<JobsQueueContextValue | null>(null)

function isJobsPage(pathname: string): boolean {
  return pathname === '/jobs' || pathname.startsWith('/jobs/')
}

export function JobsQueueProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [serverBadge, setServerBadge] = useState<QueueBadge>({
    tone: 'idle',
    count: 0,
  })
  const [bump, setBump] = useState(0)
  const [submittedTick, setSubmittedTick] = useState(0)
  const iconRef = useRef<HTMLButtonElement | null>(null)
  const memoryRef = useRef<BadgeMemory>(emptyBadgeMemory())
  const executingTotalRef = useRef(0)
  const pendingFailedRef = useRef<string[]>([])
  const ticketRef = useRef(0)
  const userIdRef = useRef<string | null>(null)
  const onJobsPageRef = useRef(false)
  onJobsPageRef.current = isJobsPage(pathname)
  userIdRef.current = user?.id ?? null

  const persist = useCallback((memory: BadgeMemory) => {
    const userId = userIdRef.current
    if (!userId) return
    writeBadgePersisted(window.localStorage, userId, memory)
  }, [])

  const badgeRecoverRef = useRef<ReturnType<
    typeof createAutoRecoverLoad
  > | null>(null)

  const refreshOnce = useCallback(async () => {
    const token = getSessionToken()
    const userId = userIdRef.current
    if (!token || !userId) {
      setServerBadge({ tone: 'idle', count: 0 })
      setBump(0)
      return
    }
    const ticket = ++ticketRef.current
    const failedEventIds = pendingFailedRef.current.slice()
    const [executingPage, problemPage] = await Promise.all([
      fetchJobs(token, { status: EXECUTING_JOB_STATUSES, pageSize: 50 }),
      fetchJobs(token, { status: PROBLEM_JOB_STATUSES, pageSize: 50 }),
    ])
    if (ticket !== ticketRef.current) return
    const executingTotal = executingPage.total ?? executingPage.items.length
    executingTotalRef.current = executingTotal
    const result = reduceQueueBadge(memoryRef.current, {
      executingTotal,
      executingIds: executingPage.items.map((job) => job.id),
      problemIds: problemPage.items.map((job) => job.id),
      failedEventIds,
      onJobsPage: onJobsPageRef.current,
      acknowledge: false,
    })
    pendingFailedRef.current = pendingFailedRef.current.filter(
      (id) => !failedEventIds.includes(id),
    )
    memoryRef.current = result.memory
    persist(result.memory)
    setServerBadge(result.badge)
    setBump(0)
  }, [persist])

  const refreshOnceRef = useRef(refreshOnce)
  refreshOnceRef.current = refreshOnce

  const refresh = useCallback(async () => {
    const controller = badgeRecoverRef.current
    if (controller) {
      try {
        await controller.run()
      } catch {
        /* keep last badge — non-transient; triggers stay off */
      }
      return
    }
    try {
      await runWithBackoff(() => refreshOnceRef.current())
    } catch {
      /* keep the last badge — a failed poll is not "everything finished" */
    }
  }, [])

  const acknowledge = useCallback(() => {
    const result = acknowledgeBadge(
      memoryRef.current,
      executingTotalRef.current,
    )
    memoryRef.current = result.memory
    persist(result.memory)
    setServerBadge(result.badge)
  }, [persist])

  useEffect(() => {
    if (!user) {
      memoryRef.current = emptyBadgeMemory()
      executingTotalRef.current = 0
      pendingFailedRef.current = []
      setServerBadge({ tone: 'idle', count: 0 })
      setBump(0)
      return
    }
    const persisted = readBadgePersisted(window.localStorage, user.id)
    memoryRef.current = {
      primed: false,
      watchedIds: [],
      attentionIds: persisted.attentionIds,
      ackedIds: persisted.ackedIds,
    }
    executingTotalRef.current = 0
    setBump(0)
    if (onJobsPageRef.current) {
      const cleared = acknowledgeBadge(memoryRef.current, 0)
      memoryRef.current = cleared.memory
      persist(cleared.memory)
      setServerBadge(cleared.badge)
    } else {
      setServerBadge(presentQueueBadge(0, persisted.attentionIds))
    }
    void refresh()
  }, [persist, refresh, user])

  useEffect(() => {
    if (!isJobsPage(pathname)) return
    acknowledge()
  }, [pathname, acknowledge])

  useEffect(() => {
    const token = getSessionToken()
    if (!token || !user) {
      badgeRecoverRef.current?.dispose()
      badgeRecoverRef.current = null
      return
    }
    const controller = createAutoRecoverLoad({
      load: () => refreshOnceRef.current(),
    })
    badgeRecoverRef.current = controller
    const sub = subscribeUserEvents(token, {
      onEvent: (ev) => {
        if (
          ev.type !== 'job.progress' &&
          ev.type !== 'job.succeeded' &&
          ev.type !== 'job.failed'
        ) {
          return
        }
        if (ev.type === 'job.failed' && ev.jobId) {
          pendingFailedRef.current.push(ev.jobId)
        }
        void refresh()
      },
    })
    const timer = window.setInterval(() => {
      void refresh()
    }, 20_000)
    return () => {
      sub.close()
      window.clearInterval(timer)
      controller.dispose()
      if (badgeRecoverRef.current === controller) {
        badgeRecoverRef.current = null
      }
    }
  }, [user, refresh])

  const registerIcon = useCallback((el: HTMLButtonElement | null) => {
    iconRef.current = el
  }, [])

  const notifyJobCreated = useCallback(
    (fromEl?: HTMLElement | null, count = 1) => {
      const added = Math.max(1, Math.floor(count))
      setBump((n) => n + added)
      setSubmittedTick((n) => n + 1)
      flyToJobsQueue(fromEl, iconRef.current)
      window.setTimeout(() => {
        void refresh()
      }, 400)
    },
    [refresh],
  )

  const badge = useMemo<QueueBadge>(() => {
    if (bump > 0) {
      const base = serverBadge.tone === 'executing' ? serverBadge.count : 0
      return { tone: 'executing', count: base + bump }
    }
    return serverBadge
  }, [bump, serverBadge])

  const value = useMemo(
    () => ({
      badge,
      submittedTick,
      registerIcon,
      notifyJobCreated,
      acknowledge,
      refresh,
    }),
    [acknowledge, badge, notifyJobCreated, refresh, registerIcon, submittedTick],
  )

  return (
    <JobsQueueContext.Provider value={value}>{children}</JobsQueueContext.Provider>
  )
}

export function useJobsQueue(): JobsQueueContextValue {
  const ctx = useContext(JobsQueueContext)
  if (!ctx) {
    throw new Error('useJobsQueue must be used within JobsQueueProvider')
  }
  return ctx
}

/** Safe for optional call sites outside the provider (tests / admin). */
export function useJobsQueueOptional(): JobsQueueContextValue | null {
  return useContext(JobsQueueContext)
}
