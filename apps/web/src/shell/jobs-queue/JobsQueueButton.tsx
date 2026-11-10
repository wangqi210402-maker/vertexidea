import { useEffect, useRef, useState } from 'react'
import { Clock, cx } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { useJobsQueue } from './JobsQueueContext'
import styles from './jobs-queue.module.css'

export function JobsQueueButton() {
  const navigate = useNavigate()
  const { activeCount, registerIcon } = useJobsQueue()
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const [badgePulse, setBadgePulse] = useState(false)
  const prevCount = useRef(activeCount)

  useEffect(() => {
    registerIcon(btnRef.current)
    return () => registerIcon(null)
  }, [registerIcon])

  useEffect(() => {
    if (activeCount > prevCount.current) {
      setBadgePulse(true)
      const t = window.setTimeout(() => setBadgePulse(false), 560)
      prevCount.current = activeCount
      return () => window.clearTimeout(t)
    }
    prevCount.current = activeCount
  }, [activeCount])

  const label =
    activeCount > 0
      ? `任务队列，进行中 ${activeCount} 个，打开任务中心`
      : '任务队列空闲，打开任务中心'

  return (
    <button
      ref={btnRef}
      type="button"
      className={cx(styles.btn, activeCount === 0 && styles.btnIdle)}
      aria-label={label}
      title={activeCount > 0 ? `进行中 ${activeCount}` : '任务中心'}
      onClick={() => {
        void navigate('/jobs')
      }}
    >
      <Clock size={16} strokeWidth={1.75} aria-hidden />
      {activeCount > 0 ? (
        <span
          className={cx(styles.badge, badgePulse && styles.badgePulse)}
          aria-hidden
        >
          {activeCount > 99 ? '99+' : activeCount}
        </span>
      ) : null}
    </button>
  )
}
