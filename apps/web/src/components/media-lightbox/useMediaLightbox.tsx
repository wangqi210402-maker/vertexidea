/**
 * Sole product entry for fullscreen still / video preview.
 * Store-backed media must open via objectKey → ensureMediaSignPairs.
 * See `.agents/standards/MEDIA_THUMBS.md`.
 */

import { useCallback, useState, type ReactNode } from 'react'
import { Button } from '@vertexidea/ui'
import {
  ensureMediaSignPairs,
  getMediaPair,
} from '../../lib/media-sign-pair'
import {
  ImageLightbox,
  type ImagePreview,
} from '../ImageLightbox'
import { VideoLightbox } from '../VideoLightbox'
import styles from './media-lightbox.module.css'

export type OpenByKeyArgs = {
  token: string
  objectKey: string
  title?: string
}

export type PresentVideoArgs = {
  url: string
  title?: string
  poster?: string | null
  /** Optional refresh when signed play URL fails (job outputs). */
  onMediaError?: () => void
}

export type MediaLightboxController = {
  openStillByKey: (args: OpenByKeyArgs) => Promise<boolean>
  openVideoByKey: (args: OpenByKeyArgs) => Promise<boolean>
  /** API-fresh DTO URL only (e.g. job output after fetchJob). Not job.input. */
  presentStill: (preview: ImagePreview) => void
  /** Same-task stills, in thumb order. `index` is the opened frame. */
  presentStillGallery: (items: ImagePreview[], index: number) => void
  /** API-fresh DTO URL only (e.g. job output after fetchJob). Not job.input. */
  presentVideo: (args: PresentVideoArgs) => void
  close: () => void
  /** Render ImageLightbox + VideoLightbox + resolve error overlay. */
  host: ReactNode
}

type PendingKey = {
  kind: 'still' | 'video'
  objectKey: string
  title?: string
  token: string
}

/**
 * Hook: one controller per page that mounts lightbox host once.
 */
export function useMediaLightbox(): MediaLightboxController {
  const [still, setStill] = useState<ImagePreview | null>(null)
  const [gallery, setGallery] = useState<ImagePreview[] | null>(null)
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [video, setVideo] = useState<PresentVideoArgs | null>(null)
  const [resolveError, setResolveError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingKey | null>(null)

  const clearGallery = useCallback(() => {
    setGallery(null)
    setGalleryIndex(0)
  }, [])

  const close = useCallback(() => {
    setStill(null)
    clearGallery()
    setVideo(null)
    setResolveError(null)
    setPending(null)
  }, [clearGallery])

  const presentStill = useCallback((preview: ImagePreview) => {
    setVideo(null)
    setResolveError(null)
    setPending(null)
    clearGallery()
    setStill(preview)
  }, [clearGallery])

  const presentStillGallery = useCallback((items: ImagePreview[], index: number) => {
    const usable: ImagePreview[] = []
    let next = 0
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (!item?.url.trim()) continue
      if (i === index) next = usable.length
      usable.push(item)
    }
    if (!usable.length) return
    if (index < 0 || index >= items.length || !items[index]?.url.trim()) {
      next = Math.min(Math.max(0, index), usable.length - 1)
    }
    setVideo(null)
    setResolveError(null)
    setPending(null)
    setStill(null)
    setGallery(usable)
    setGalleryIndex(next)
  }, [])

  const stepGallery = useCallback((delta: -1 | 1) => {
    setGalleryIndex((current) => {
      const last = (gallery?.length ?? 1) - 1
      return Math.min(Math.max(0, current + delta), last)
    })
  }, [gallery])

  const presentVideo = useCallback((args: PresentVideoArgs) => {
    setStill(null)
    clearGallery()
    setResolveError(null)
    setPending(null)
    setVideo(args)
  }, [clearGallery])

  const openStillByKey = useCallback(async (args: OpenByKeyArgs) => {
    const key = args.objectKey.trim()
    if (!key) {
      setStill(null)
      clearGallery()
      setVideo(null)
      setPending(null)
      setResolveError('无法放大：缺少对象键')
      return false
    }
    setPending({
      kind: 'still',
      objectKey: key,
      title: args.title,
      token: args.token,
    })
    setResolveError(null)
    setVideo(null)
    clearGallery()
    setStill(null)
    try {
      await ensureMediaSignPairs(args.token, [key])
      const pair = getMediaPair(key)
      if (!pair?.url) {
        setResolveError('无法加载原图（签名失败或对象不存在）')
        return false
      }
      setPending(null)
      setStill({ url: pair.url, alt: args.title?.trim() || '预览' })
      return true
    } catch {
      setResolveError('无法加载原图（网络或签名失败）')
      return false
    }
  }, [clearGallery])

  const openVideoByKey = useCallback(async (args: OpenByKeyArgs) => {
    const key = args.objectKey.trim()
    if (!key) {
      setStill(null)
      clearGallery()
      setVideo(null)
      setPending(null)
      setResolveError('无法播放：缺少对象键')
      return false
    }
    setPending({
      kind: 'video',
      objectKey: key,
      title: args.title,
      token: args.token,
    })
    setResolveError(null)
    clearGallery()
    setStill(null)
    setVideo(null)
    try {
      await ensureMediaSignPairs(args.token, [key])
      const pair = getMediaPair(key)
      if (!pair?.url) {
        setResolveError('无法播放视频（签名失败或对象不存在）')
        return false
      }
      setPending(null)
      setVideo({
        url: pair.url,
        title: args.title,
        poster: pair.thumbUrl,
        onMediaError: () => {
          void openVideoByKey(args)
        },
      })
      return true
    } catch {
      setResolveError('无法播放视频（网络或签名失败）')
      return false
    }
  }, [clearGallery])

  const retryPending = useCallback(() => {
    if (!pending) return
    if (pending.kind === 'still') {
      void openStillByKey({
        token: pending.token,
        objectKey: pending.objectKey,
        title: pending.title,
      })
      return
    }
    void openVideoByKey({
      token: pending.token,
      objectKey: pending.objectKey,
      title: pending.title,
    })
  }, [openStillByKey, openVideoByKey, pending])

  const activeStill = gallery ? (gallery[galleryIndex] ?? null) : still
  const galleryNav =
    gallery && gallery.length > 1
      ? { index: galleryIndex, count: gallery.length, onStep: stepGallery }
      : undefined

  const host = (
    <>
      <ImageLightbox preview={activeStill} onClose={close} gallery={galleryNav} />
      {video ? (
        <VideoLightbox
          url={video.url}
          title={video.title}
          poster={video.poster}
          onClose={close}
          onMediaError={video.onMediaError}
        />
      ) : null}
      {resolveError ? (
        <div className={styles.errorRoot} role="alertdialog" aria-modal="true">
          <div className={styles.errorPanel}>
            <p className={styles.errorText}>{resolveError}</p>
            <div className={styles.errorActions}>
              {pending ? (
                <Button type="button" size="sm" variant="primary" onClick={retryPending}>
                  重试
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="ghost" onClick={close}>
                关闭
              </Button>
            </div>
          </div>
          <button
            type="button"
            className={styles.errorBackdrop}
            aria-label="关闭"
            onClick={close}
          />
        </div>
      ) : null}
    </>
  )

  return {
    openStillByKey,
    openVideoByKey,
    presentStill,
    presentStillGallery,
    presentVideo,
    close,
    host,
  }
}
