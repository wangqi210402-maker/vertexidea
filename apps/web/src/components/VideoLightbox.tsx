import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { IconButton, X } from '@vertexidea/ui'
import styles from './video-lightbox.module.css'

export type VideoLightboxProps = {
  url: string
  title?: string
  poster?: string | null
  onClose: () => void
  /** Dialog accessible name. */
  label?: string
}

/**
 * Fullscreen video player (portal to body). Sibling to JobOutputLightbox —
 * image zoom/pan stays there; this is controls + autoplay only.
 */
export function VideoLightbox({
  url,
  title,
  poster,
  onClose,
  label = '视频全屏播放',
}: VideoLightboxProps) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
      const el = videoRef.current
      if (el) {
        try {
          el.pause()
        } catch {
          /* ignore */
        }
      }
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    el.load()
    void el.play().catch(() => {
      /* autoplay may be blocked; controls remain */
    })
  }, [url])

  return createPortal(
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <header className={styles.bar}>
        <p className={styles.title}>{title?.trim() || '视频预览'}</p>
        <IconButton
          className={styles.close}
          icon={X}
          aria-label="关闭播放"
          autoFocus
          onClick={onClose}
        />
      </header>
      <div
        className={styles.stage}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <video
          ref={videoRef}
          className={styles.video}
          src={url}
          poster={poster?.trim() || undefined}
          controls
          autoPlay
          playsInline
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    </div>,
    document.body,
  )
}
