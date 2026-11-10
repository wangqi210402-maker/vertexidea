import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Clock, cx } from '@vertexidea/ui'
import { useNavigate } from 'react-router-dom'
import { useJobsQueue } from './JobsQueueContext'
import styles from './jobs-queue.module.css'

const HINT_MS = 8000

export function JobsQueueButton() {
  const navigate = useNavigate()
  const { activeCount, registerIcon, submittedTick } = useJobsQueue()
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const hintRef = useRef<HTMLDivElement | null>(null)
  const [badgePulse, setBadgePulse] = useState(false)
  const [hint, setHint] = useState(false)
  const [hintPos, setHintPos] = useState<{ top: number; right: number } | null>(
    null,
  )
  const prevCount = useRef(activeCount)
  const shownAt = useRef(0)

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

  useEffect(() => {
    if (!submittedTick) return
    const place = () => {
      const rect = btnRef.current?.getBoundingClientRect()
      if (!rect) return
      setHintPos({
        top: rect.bottom + 10,
        right: Math.max(12, window.innerWidth - rect.right),
      })
    }
    place()
    shownAt.current = Date.now()
    setHint(true)
    const hide = window.setTimeout(() => setHint(false), HINT_MS)
    window.addEventListener('resize', place)
    return () => {
      window.clearTimeout(hide)
      window.removeEventListener('resize', place)
    }
  }, [submittedTick])

  useEffect(() => {
    if (!hint) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setHint(false)
    }
    const onPointer = (ev: PointerEvent) => {
      if (Date.now() - shownAt.current < 400) return
      const node = ev.target
      if (!(node instanceof Node)) return
      if (btnRef.current?.contains(node) || hintRef.current?.contains(node)) return
      setHint(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [hint])

  const label =
    activeCount > 0
      ? `任务队列，进行中 ${activeCount} 个，打开任务中心`
      : '任务队列空闲，打开任务中心'

  const openJobs = () => {
    setHint(false)
    void navigate('/jobs')
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={cx(styles.btn, activeCount === 0 && styles.btnIdle)}
        aria-label={label}
        title={activeCount > 0 ? `进行中 ${activeCount}` : '任务中心'}
        onClick={openJobs}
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
      {hint && hintPos
        ? createPortal(
            <div
              ref={hintRef}
              className={styles.hint}
              style={{ top: hintPos.top, right: hintPos.right }}
              role="status"
            >
              <p className={styles.hintTitle}>已加入任务队列</p>
              <p className={styles.hintBody}>进度和结果在任务中心查看。</p>
              <button type="button" className={styles.hintGo} onClick={openJobs}>
                打开任务中心
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
