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
import { JobStatus } from '@vertexidea/shared'
import { fetchJobs } from '../../api/jobs'
import { subscribeUserEvents } from '../../api/realtime'
import { useAuth } from '../../auth/AuthContext'
import { getSessionToken } from '../../auth/session'
import { flyToJobsQueue } from './fly-to-queue'

const ACTIVE_STATUS = [
  JobStatus.Queued,
  JobStatus.Running,
  JobStatus.Partial,
].join(',')

type JobsQueueContextValue = {
  activeCount: number
  /** Increments each time a job is submitted, so the queue button can point at itself. */
  submittedTick: number
  registerIcon: (el: HTMLButtonElement | null) => void
  /** Optimistic bump + fly animation; then refresh from API. */
  notifyJobCreated: (fromEl?: HTMLElement | null, count?: number) => void
  refresh: () => void
}

const JobsQueueContext = createContext<JobsQueueContextValue | null>(null)

export function JobsQueueProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [activeCount, setActiveCount] = useState(0)
  const [submittedTick, setSubmittedTick] = useState(0)
  const iconRef = useRef<HTMLButtonElement | null>(null)

  const refresh = useCallback(async () => {
    const token = getSessionToken()
    if (!token) {
      setActiveCount(0)
      return
    }
    try {
      const page = await fetchJobs(token, {
        status: ACTIVE_STATUS,
        pageSize: 50,
      })
      setActiveCount(page.total ?? page.items.length)
    } catch {
      /* keep last known count — topbar must not toast on poll failure */
    }
  }, [])

  useEffect(() => {
    if (!user) {
      setActiveCount(0)
      return
    }
    void refresh()
  }, [user, refresh])

  useEffect(() => {
    const token = getSessionToken()
    if (!token || !user) return
    const sub = subscribeUserEvents(token, {
      onEvent: (ev) => {
        if (
          ev.type === 'job.progress' ||
          ev.type === 'job.succeeded' ||
          ev.type === 'job.failed'
        ) {
          void refresh()
        }
      },
    })
    const timer = window.setInterval(() => {
      void refresh()
    }, 20_000)
    return () => {
      sub.close()
      window.clearInterval(timer)
    }
  }, [user, refresh])

  const registerIcon = useCallback((el: HTMLButtonElement | null) => {
    iconRef.current = el
  }, [])

  const notifyJobCreated = useCallback(
    (fromEl?: HTMLElement | null, count = 1) => {
      const bump = Math.max(1, Math.floor(count))
      setActiveCount((n) => n + bump)
      setSubmittedTick((n) => n + 1)
      flyToJobsQueue(fromEl, iconRef.current)
      window.setTimeout(() => {
        void refresh()
      }, 400)
    },
    [refresh],
  )

  const value = useMemo(
    () => ({
      activeCount,
      submittedTick,
      registerIcon,
      notifyJobCreated,
      refresh,
    }),
    [activeCount, submittedTick, registerIcon, notifyJobCreated, refresh],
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
