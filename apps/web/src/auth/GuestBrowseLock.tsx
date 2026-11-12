import {
  useCallback,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthContext'
import { useLoginGateOptional } from './LoginGate'
import styles from './guest-browse-lock.module.css'

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
])

/**
 * Guest preview lock (A12): sidebar/topbar stay interactive; main content is
 * scroll-only. Any click / focus into controls / drop → LoginGate.
 */
export function GuestBrowseLock({ children }: { children: ReactNode }) {
  const { token, status } = useAuth()
  const gate = useLoginGateOptional()
  const locked = status !== 'booting' && !token

  const gateAction = useCallback(() => {
    gate?.requestLogin({
      reason: '登录后即可使用完整功能',
      force: true,
    })
  }, [gate])

  const onClickCapture = useCallback(
    (e: MouseEvent) => {
      if (!locked) return
      e.preventDefault()
      e.stopPropagation()
      gateAction()
    },
    [locked, gateAction],
  )

  const onFocusInCapture = useCallback(
    (e: FocusEvent) => {
      if (!locked) return
      const el = e.target
      if (!(el instanceof HTMLElement)) return
      if (
        el.matches(
          'input, textarea, select, button, a, [contenteditable="true"], [role="button"], [tabindex]',
        )
      ) {
        el.blur()
        gateAction()
      }
    },
    [locked, gateAction],
  )

  const onKeyDownCapture = useCallback(
    (e: KeyboardEvent) => {
      if (!locked) return
      if (SCROLL_KEYS.has(e.key)) return
      if (e.key === 'Tab') return
      const el = e.target
      if (
        el instanceof HTMLElement &&
        el.matches('input, textarea, select, [contenteditable="true"]')
      ) {
        e.preventDefault()
        e.stopPropagation()
        gateAction()
      }
    },
    [locked, gateAction],
  )

  const onDragCapture = useCallback(
    (e: DragEvent) => {
      if (!locked) return
      e.preventDefault()
      e.stopPropagation()
      gateAction()
    },
    [locked, gateAction],
  )

  if (!locked) return <>{children}</>

  return (
    <div
      className={styles.lock}
      data-guest-browse-lock=""
      onClickCapture={onClickCapture}
      onFocusCapture={onFocusInCapture}
      onKeyDownCapture={onKeyDownCapture}
      onDragEnterCapture={onDragCapture}
      onDragOverCapture={onDragCapture}
      onDropCapture={onDragCapture}
    >
      {children}
    </div>
  )
}
