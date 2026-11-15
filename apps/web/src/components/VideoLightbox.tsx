import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton, X } from '@vertexidea/ui'
import styles from './video-lightbox.module.css'

export type VideoLightboxProps = {
  url: string
  title?: string
  poster?: string | null
  onClose: () => void
  /** Dialog accessible name. */
  label?: string
  /**
   * Fired when media fails to load (e.g. expired signed URL).
   * Parent should refresh signatures and pass a new `url`.
   */
  onMediaError?: () => void
}

/**
 * Fullscreen video player (portal to body). Sibling to ImageLightbox —
 * image zoom/pan stays there; this is controls + autoplay only.
 *
 * Progressive play: keep signed HTTPS `src` (no blob fetch). Ingest remuxes
 * MP4 with `+faststart`; TOS CORS exposes Range / Content-Range.
 */
export function VideoLightbox({
  url,
  title,
  poster,
  onClose,
  label = '视频全屏播放',
  onMediaError,
}: VideoLightboxProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const refreshTriedForUrl = useRef<string | null>(null)
  const [mediaError, setMediaError] = useState(false)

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
    setMediaError(false)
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
        {mediaError ? (
          <div className={styles.errorBox} role="alert">
            <p className={styles.errorText}>视频加载失败（链接可能已过期）</p>
            {onMediaError ? (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={(e) => {
                  e.stopPropagation()
                  refreshTriedForUrl.current = null
                  setMediaError(false)
                  onMediaError()
                }}
              >
                重新加载
              </Button>
            ) : null}
          </div>
        ) : (
          <video
            ref={videoRef}
            className={styles.video}
            src={url}
            poster={poster?.trim() || undefined}
            preload="auto"
            controls
            autoPlay
            playsInline
            onClick={(e) => e.stopPropagation()}
            onError={() => {
              if (onMediaError && refreshTriedForUrl.current !== url) {
                refreshTriedForUrl.current = url
                onMediaError()
                return
              }
              setMediaError(true)
            }}
          />
        )}
      </div>
    </div>,
    document.body,
  )
}
