import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  defaultTrimRange,
  dragTrimEdge,
  slideTrimWindow,
  trimmedDurationIssue,
  type TrimRange,
} from '@vertexidea/shared'
import { Button, Dialog } from '@vertexidea/ui'
import styles from './trim.module.css'

type DragMode = 'start' | 'end' | 'window' | 'scrub'

type VideoTrimDialogProps = {
  open: boolean
  src: string
  durationSec: number
  minSec: number
  maxSec: number
  modelLabel: string
  pending: boolean
  error: string | null
  onClose: () => void
  onConfirm: (range: TrimRange) => void
}

export function VideoTrimDialog({
  open,
  src,
  durationSec,
  minSec,
  maxSec,
  modelLabel,
  pending,
  error,
  onClose,
  onConfirm,
}: VideoTrimDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const railRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const rangeRef = useRef<TrimRange>(
    defaultTrimRange({ durationSec, minSec, maxSec }),
  )
  const dragRef = useRef<{
    mode: DragMode
    originX: number
    origin: TrimRange
  } | null>(null)
  const playingRef = useRef(false)
  const seekAt = useRef<number | null>(null)
  const seekRaf = useRef<number | null>(null)
  const [range, setRange] = useState<TrimRange>(() =>
    defaultTrimRange({ durationSec, minSec, maxSec }),
  )
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [dragMode, setDragMode] = useState<DragMode | null>(null)

  rangeRef.current = range
  playingRef.current = playing

  useEffect(() => {
    if (!open) return
    const next = defaultTrimRange({ durationSec, minSec, maxSec })
    setRange(next)
    setPlayhead(next.startSec)
    setPlaying(false)
    setDragMode(null)
    const video = videoRef.current
    if (video) {
      video.pause()
      video.currentTime = next.startSec
    }
  }, [open, src, durationSec, minSec, maxSec])

  useEffect(() => {
    return () => {
      if (seekRaf.current != null) cancelAnimationFrame(seekRaf.current)
    }
  }, [])

  const issue = trimmedDurationIssue(range.endSec - range.startSec, minSec, maxSec)
  const duration = durationSec > 0 ? durationSec : 1
  const ticks = timelineTicks(durationSec)

  const clientToSec = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || durationSec <= 0) return 0
    const ratio = (clientX - rect.left) / rect.width
    return quantize(Math.min(durationSec, Math.max(0, ratio * durationSec)))
  }

  const previewSeek = (sec: number) => {
    seekAt.current = sec
    setPlayhead(sec)
    if (seekRaf.current != null) return
    const pump = () => {
      seekRaf.current = null
      const video = videoRef.current
      const target = seekAt.current
      if (!video || target == null) return
      if (video.seeking) {
        seekRaf.current = requestAnimationFrame(pump)
        return
      }
      if (Math.abs(video.currentTime - target) > 0.03) {
        video.currentTime = target
      }
    }
    seekRaf.current = requestAnimationFrame(pump)
  }

  const commitRange = (next: TrimRange) => {
    rangeRef.current = next
    setRange(next)
  }

  const beginDrag = (event: PointerEvent<HTMLDivElement>, mode: DragMode) => {
    if (pending || durationSec <= 0) return
    event.preventDefault()
    event.stopPropagation()
    const rail = railRef.current
    if (!rail) return
    rail.setPointerCapture(event.pointerId)
    dragRef.current = { mode, originX: event.clientX, origin: rangeRef.current }
    setDragMode(mode)
    const video = videoRef.current
    if (video && !video.paused) {
      video.pause()
      setPlaying(false)
    }
    if (mode === 'start') previewSeek(rangeRef.current.startSec)
    else if (mode === 'end') previewSeek(rangeRef.current.endSec)
    else if (mode === 'scrub') previewSeek(clientToSec(event.clientX))
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || durationSec <= 0) return
    if (drag.mode === 'scrub') {
      previewSeek(clientToSec(event.clientX))
      return
    }
    if (drag.mode === 'window') {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0) return
      const deltaSec = ((event.clientX - drag.originX) / rect.width) * durationSec
      const next = slideTrimWindow({
        durationSec,
        startSec: drag.origin.startSec,
        endSec: drag.origin.endSec,
        deltaSec,
        minSec,
        maxSec,
      })
      commitRange(next)
      previewSeek(next.startSec)
      return
    }
    const next = dragTrimEdge({
      durationSec,
      startSec: drag.origin.startSec,
      endSec: drag.origin.endSec,
      edge: drag.mode,
      nextSec: clientToSec(event.clientX),
      minSec,
      maxSec,
    })
    commitRange(next)
    previewSeek(drag.mode === 'start' ? next.startSec : next.endSec)
  }

  const endDrag = () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    setDragMode(null)
    if (drag.mode === 'scrub') return
    const video = videoRef.current
    if (!video) return
    const { startSec, endSec } = rangeRef.current
    if (video.currentTime < startSec || video.currentTime > endSec) {
      previewSeek(startSec)
    }
  }

  const togglePlay = () => {
    const video = videoRef.current
    if (!video || pending) return
    if (video.paused) {
      if (video.currentTime < range.startSec || video.currentTime >= range.endSec - 0.05) {
        video.currentTime = range.startSec
      }
      void video.play()
      setPlaying(true)
      return
    }
    video.pause()
    setPlaying(false)
  }

  const onTimeUpdate = () => {
    const video = videoRef.current
    if (!video || dragRef.current) return
    const { startSec, endSec } = rangeRef.current
    if (video.currentTime >= endSec - 0.04 && playingRef.current) {
      video.currentTime = startSec
    }
    setPlayhead(video.currentTime)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target
    const onControl =
      target instanceof HTMLElement &&
      Boolean(target.closest('button, input, textarea, a'))
    if (event.key === ' ' && !onControl) {
      event.preventDefault()
      togglePlay()
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const video = videoRef.current
    if (!video) return
    const dir = event.key === 'ArrowLeft' ? -0.1 : 0.1
    const next = quantize(
      Math.min(range.endSec, Math.max(range.startSec, video.currentTime + dir)),
    )
    video.pause()
    setPlaying(false)
    video.currentTime = next
    setPlayhead(next)
  }

  const chipSec =
    dragMode === 'start'
      ? range.startSec
      : dragMode === 'end'
        ? range.endSec
        : dragMode === 'window'
          ? range.startSec
          : null

  return (
    <Dialog
      open={open}
      size="lg"
      fit
      title="裁剪参考视频"
      description={`选出 ${minSec}–${maxSec} 秒，作为${modelLabel}的参考片。拖两侧手柄调入点出点，拖中间移动整段。`}
      onClose={() => {
        if (!pending) onClose()
      }}
      footer={
        <>
          <Button variant="ghost" disabled={pending} onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={pending || issue != null || durationSec <= 0}
            onClick={() => onConfirm(range)}
          >
            {pending ? '裁剪中…' : '使用这段'}
          </Button>
        </>
      }
    >
      <div className={styles.stage} onKeyDown={onKeyDown}>
        <div className={styles.preview}>
          <video
            ref={videoRef}
            className={styles.video}
            src={src}
            playsInline
            preload="auto"
            onTimeUpdate={onTimeUpdate}
            onPause={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
          />
        </div>
        <div className={styles.transport}>
          <Button size="sm" disabled={pending || durationSec <= 0} onClick={togglePlay}>
            {playing ? '暂停' : '播放'}
          </Button>
          <span className={styles.clock}>
            {formatTrimClock(playhead)} / {formatTrimClock(range.endSec)}
          </span>
        </div>
        <div
          ref={railRef}
          className={dragMode ? styles.railDragging : styles.rail}
          data-drag-mode={dragMode ?? undefined}
          role="group"
          aria-label="裁剪时间轴"
          tabIndex={0}
          onPointerDown={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-drag]')
            ) {
              return
            }
            beginDrag(event, 'scrub')
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          <div ref={trackRef} className={styles.trackBox}>
            <div className={styles.track}>
              <div className={styles.ruler} />
              <div
                className={styles.shade}
                style={{ left: 0, width: pct(range.startSec, duration) }}
              />
              <div
                className={styles.window}
                style={{
                  left: pct(range.startSec, duration),
                  width: pct(range.endSec - range.startSec, duration),
                }}
              />
              <div
                className={styles.shade}
                style={{ left: pct(range.endSec, duration), right: 0 }}
              />
            </div>
            <div
              className={styles.windowHit}
              data-drag="window"
              style={{
                left: pct(range.startSec, duration),
                width: pct(range.endSec - range.startSec, duration),
              }}
              onPointerDown={(event) => beginDrag(event, 'window')}
            />
            <div
              className={
                dragMode === 'start'
                  ? `${styles.handle} ${styles.handleActive}`
                  : styles.handle
              }
              data-drag="start"
              role="slider"
              aria-label="入点"
              aria-valuemin={0}
              aria-valuemax={range.endSec}
              aria-valuenow={range.startSec}
              aria-valuetext={formatTrimClock(range.startSec)}
              style={{ left: pct(range.startSec, duration) }}
              onPointerDown={(event) => beginDrag(event, 'start')}
            />
            <div
              className={
                dragMode === 'end'
                  ? `${styles.handle} ${styles.handleActive}`
                  : styles.handle
              }
              data-drag="end"
              role="slider"
              aria-label="出点"
              aria-valuemin={range.startSec}
              aria-valuemax={durationSec}
              aria-valuenow={range.endSec}
              aria-valuetext={formatTrimClock(range.endSec)}
              style={{ left: pct(range.endSec, duration) }}
              onPointerDown={(event) => beginDrag(event, 'end')}
            />
            <div className={styles.playhead} style={{ left: pct(playhead, duration) }} />
            {chipSec != null ? (
              <div className={styles.chip} style={{ left: pct(chipSec, duration) }}>
                {formatTrimClock(chipSec)}
              </div>
            ) : null}
          </div>
          <div className={styles.ticks} aria-hidden>
            {ticks.map((sec) => (
              <span key={sec} className={styles.tick} style={{ left: pct(sec, duration) }}>
                {formatTick(sec)}
              </span>
            ))}
          </div>
        </div>
        <div className={styles.meta}>
          <span>
            入点 {formatTrimClock(range.startSec)} · 出点 {formatTrimClock(range.endSec)}
          </span>
          <span>
            已选 <strong>{(range.endSec - range.startSec).toFixed(1)}</strong> 秒 · 上限{' '}
            {maxSec} 秒
          </span>
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
      </div>
    </Dialog>
  )
}

function pct(sec: number, duration: number): string {
  if (duration <= 0) return '0%'
  return `${Math.min(100, Math.max(0, (sec / duration) * 100))}%`
}

function quantize(sec: number): number {
  return Math.round(sec * 10) / 10
}

function formatTrimClock(sec: number): string {
  const clamped = Math.max(0, sec)
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped - minutes * 60
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`
}

function formatTick(sec: number): string {
  const whole = Math.max(0, Math.round(sec))
  const minutes = Math.floor(whole / 60)
  const seconds = whole % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function timelineTicks(durationSec: number): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [0]
  const step =
    durationSec <= 8 ? 1 : durationSec <= 20 ? 2 : durationSec <= 45 ? 5 : 10
  const ticks: number[] = [0]
  for (let sec = step; sec < durationSec - step * 0.35; sec += step) {
    ticks.push(sec)
  }
  ticks.push(durationSec)
  return ticks
}
