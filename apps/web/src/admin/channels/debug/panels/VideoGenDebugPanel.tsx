import { useEffect, useMemo, useState } from 'react'
import type {
  AdminModelDebugRequest,
  AdminModelDebugResult,
} from '@vertexidea/shared'
import {
  defaultVideoAspectRatio,
  defaultVideoDuration,
  defaultVideoResolution,
  parseVideoCapabilities,
  resolveVideoWireParams,
  videoDurationRange,
} from '@vertexidea/shared'
import { Button, Chip, Field, Select, Slider, Textarea } from '@vertexidea/ui'
import type { VideoGenDebugPanelProps } from '../types'
import shell from '../debug.module.css'
import styles from './videoGen.module.css'

const HISTORY_MAX = 12
const PREVIEW_UI_MAX = 2400
/** Long timeout — video is async; server clamps video to ≤180s. */
const VIDEO_TIMEOUT_MS = 120_000

type HistoryEntry = {
  id: string
  at: number
  modelLabel: string
  prompt: string
  duration: number | null
  aspect: string
  resolution: string
  generateAudio: boolean
  videoUrls: string[]
  result: AdminModelDebugResult
}

function newKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function looksLikeVideoUrl(value: string): boolean {
  if (value.startsWith('data:video/')) return true
  if (!/^https?:\/\//i.test(value)) return false
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(value)) return true
  return true
}

function collectFromParsed(
  value: unknown,
  into: Set<string>,
  keyHint = '',
): void {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return
    if (
      /url|video|uri|src|mp4|file/i.test(keyHint) &&
      looksLikeVideoUrl(trimmed)
    ) {
      into.add(trimmed)
      return
    }
    if (
      trimmed.startsWith('data:video/') ||
      /^https?:\/\/.+\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(trimmed)
    ) {
      into.add(trimmed)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectFromParsed(item, into, keyHint)
    return
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectFromParsed(v, into, k)
    }
  }
}

/** Pull playable video URL candidates from debug responsePreview. */
export function extractVideoUrls(responsePreview: string): string[] {
  const found = new Set<string>()
  const raw = responsePreview.trim()
  if (!raw) return []

  try {
    collectFromParsed(JSON.parse(raw), found)
  } catch {
    // Non-JSON preview — fall through to regex.
  }

  const re = /https?:\/\/[^\s"'\\<>)\]]+/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(raw)) !== null) {
    const cleaned = match[0].replace(/[.,;]+$/, '')
    if (
      /\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(cleaned) ||
      /\/video|\/videos|\/media|\/content/i.test(cleaned)
    ) {
      found.add(cleaned)
    }
  }

  return [...found]
}

function truncatePreview(text: string): string {
  if (text.length <= PREVIEW_UI_MAX) return text
  return `${text.slice(0, PREVIEW_UI_MAX)}\n…(truncated)`
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return String(ts)
  }
}

function formatDurationLabel(seconds: number): string {
  if (seconds === -1) return '自动（-1）'
  return `${seconds}s`
}

function buildVideoBody(
  prompt: string,
  wire: {
    size?: string
    aspectRatio?: string
    resolution?: string
    duration?: number
    generateAudio?: boolean
  },
): AdminModelDebugRequest {
  const body: AdminModelDebugRequest = {
    prompt,
    timeoutMs: VIDEO_TIMEOUT_MS,
  }
  if (wire.size) body.size = wire.size
  if (wire.aspectRatio) {
    body.aspectRatio = wire.aspectRatio
    body.aspect = wire.aspectRatio
  }
  if (wire.resolution) body.resolution = wire.resolution
  if (wire.duration != null) body.duration = wire.duration
  if (typeof wire.generateAudio === 'boolean') {
    body.generateAudio = wire.generateAudio
  }
  return body
}

/**
 * VIDEO modality smoke panel — duration/aspect/resolution/audio from selected
 * model capabilities (catalog), not hardcoded lists.
 * Shell owns ModelPicker; this panel owns composer / params / video stage.
 */
export function VideoGenDebugPanel({
  catalog,
  call,
}: VideoGenDebugPanelProps) {
  const { selected, modelId } = catalog
  const busy = call.busy

  const caps = useMemo(
    () => parseVideoCapabilities(selected?.capabilities),
    [selected?.capabilities],
  )
  const aspectOptions = caps.aspectRatios ?? []
  const resolutionOptions = caps.resolutions ?? []
  const durationRange = useMemo(() => videoDurationRange(caps), [caps])
  const audioCapable = caps.generateAudio === true
  const durationAutoCapable = caps.durationAuto === true

  const [prompt, setPrompt] = useState('')
  /** Wire duration: positive seconds, or `-1` when auto. */
  const [duration, setDuration] = useState<number | ''>('')
  /** Last numeric slider position — kept when auto (`-1`) is selected. */
  const [sliderSeconds, setSliderSeconds] = useState(5)
  const [aspect, setAspect] = useState('')
  const [resolution, setResolution] = useState('')
  const [generateAudio, setGenerateAudio] = useState(false)
  const [videoUrls, setVideoUrls] = useState<string[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null)
  const [viewResult, setViewResult] = useState<AdminModelDebugResult | null>(
    null,
  )

  useEffect(() => {
    setAspect(defaultVideoAspectRatio(caps))
    setResolution(defaultVideoResolution(caps))
    const d = defaultVideoDuration(caps)
    setDuration(d ?? '')
    if (d != null && d > 0) setSliderSeconds(d)
    else if (durationRange) setSliderSeconds(durationRange.min)
    setGenerateAudio(
      audioCapable ? (caps.defaultGenerateAudio !== false) : false,
    )
  }, [modelId, caps, audioCapable, durationRange])

  const promptReady = prompt.trim().length > 0

  const showEntry = (entry: HistoryEntry) => {
    setActiveHistoryId(entry.id)
    setViewResult(entry.result)
    setVideoUrls(entry.videoUrls)
    setPrompt(entry.prompt)
    setDuration(entry.duration ?? '')
    if (entry.duration != null && entry.duration > 0) {
      setSliderSeconds(entry.duration)
    }
    setAspect(entry.aspect)
    setResolution(entry.resolution)
    setGenerateAudio(entry.generateAudio)
  }

  const runGenerate = async () => {
    if (!modelId || !promptReady || busy) return
    setVideoUrls([])
    setActiveHistoryId(null)
    setViewResult(null)

    const wire = resolveVideoWireParams(caps, {
      aspectRatio: aspect || undefined,
      resolution: resolution || undefined,
      duration: typeof duration === 'number' ? duration : undefined,
      generateAudio: audioCapable ? generateAudio : undefined,
    })

    const next = await call.run(
      modelId,
      buildVideoBody(prompt.trim(), wire),
    )
    if (!next) return

    const urls = extractVideoUrls(next.responsePreview)
    setViewResult(next)
    setVideoUrls(urls)
    const entry: HistoryEntry = {
      id: newKey('hist'),
      at: Date.now(),
      modelLabel: selected
        ? `${selected.channelTitle} · ${selected.label}`
        : next.modelKey,
      prompt: prompt.trim(),
      duration: wire.duration ?? null,
      aspect: wire.aspectRatio ?? '',
      resolution: wire.resolution ?? '',
      generateAudio: audioCapable && generateAudio,
      videoUrls: urls,
      result: next,
    }
    setActiveHistoryId(entry.id)
    setHistory((prev) => [entry, ...prev].slice(0, HISTORY_MAX))
  }

  const result = viewResult

  return (
    <div className={shell.panelSlot} data-modality="video">
      <div className={shell.panelForm}>
        <Field label="Prompt" htmlFor="video-debug-prompt">
          <Textarea
            id="video-debug-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={busy}
            placeholder="描述要生成的短视频…"
            required
          />
        </Field>

        {durationRange ? (
          <Field
            label="时长"
            htmlFor="video-debug-duration"
            hint={`${durationRange.min}–${durationRange.max}s`}
          >
            <div className={styles.durationBlock}>
              <Slider
                id="video-debug-duration"
                min={durationRange.min}
                max={durationRange.max}
                step={durationRange.step}
                value={sliderSeconds}
                valueLabel={
                  duration === -1 ? '自动' : formatDurationLabel(sliderSeconds)
                }
                disabled={busy || !modelId || duration === -1}
                onValueChange={(v) => {
                  setSliderSeconds(v)
                  setDuration(v)
                }}
              />
              {durationAutoCapable ? (
                <Chip
                  active={duration === -1}
                  disabled={busy || !modelId}
                  onClick={() => {
                    if (duration === -1) {
                      setDuration(sliderSeconds)
                    } else {
                      setDuration(-1)
                    }
                  }}
                >
                  自动（-1）
                </Chip>
              ) : null}
            </div>
          </Field>
        ) : null}

        <div className={styles.row}>
          {aspectOptions.length > 0 ? (
            <Field label="画幅" htmlFor="video-debug-aspect">
              <Select
                id="video-debug-aspect"
                placement="auto"
                value={aspect}
                onChange={(e) => setAspect(e.target.value)}
                disabled={busy || !modelId}
              >
                {aspectOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {resolutionOptions.length > 0 ? (
            <Field label="分辨率" htmlFor="video-debug-resolution">
              <Select
                id="video-debug-resolution"
                placement="auto"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                disabled={busy || !modelId}
              >
                {resolutionOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>

        {audioCapable ? (
          <div className={styles.audioRow}>
            <Button
              type="button"
              variant={generateAudio ? 'primary' : 'default'}
              aria-pressed={generateAudio}
              disabled={busy}
              onClick={() => setGenerateAudio((v) => !v)}
            >
              {generateAudio ? '开声音 · 开' : '开声音 · 关'}
            </Button>
          </div>
        ) : null}

        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={busy || !modelId || !promptReady}
            onClick={() => void runGenerate()}
          >
            {busy ? '查询任务中…' : '生成'}
          </Button>
        </div>
      </div>

      {busy ? (
        <p className={styles.pendingText} aria-live="polite">
          查询任务中…服务端正在轮询上游 task（最长约 2 分钟），完成后返回可播放 URL
        </p>
      ) : null}

      {call.error ? <p className={styles.errorText}>{call.error}</p> : null}

      {history.length > 0 ? (
        <div className={styles.history}>
          <p className={styles.historyLabel}>本次视频预览</p>
          <div className={styles.historyStrip} role="list">
            {history.map((entry) => {
              const thumb = entry.videoUrls[0]
              const active = entry.id === activeHistoryId
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="listitem"
                  className={
                    active
                      ? `${styles.historyItem} ${styles.historyItemActive}`
                      : styles.historyItem
                  }
                  onClick={() => showEntry(entry)}
                  title={entry.prompt}
                >
                  {thumb ? (
                    <video
                      className={styles.historyThumb}
                      src={thumb}
                      muted
                      preload="metadata"
                    />
                  ) : (
                    <span className={styles.historyThumbEmpty}>
                      {entry.result.taskId
                        ? `task…${entry.result.taskId.slice(-6)}`
                        : entry.result.ok
                          ? '无 URL'
                          : '失败'}
                    </span>
                  )}
                  <span
                    className={`${styles.historyMeta} ${
                      entry.result.ok ? styles.historyOk : styles.historyBad
                    }`}
                  >
                    {entry.result.ok ? 'OK' : 'ERR'} · {formatTime(entry.at)}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {result ? (
        <div className={result.ok ? styles.resultOk : styles.resultBad}>
          <div className={styles.resultHead}>
            <strong>{result.ok ? '成功' : '失败'}</strong>
            {result.taskId ? (
              <span className={styles.taskId} title={result.taskId}>
                taskId {result.taskId}
              </span>
            ) : (
              <span className={shell.metaLine}>无 taskId</span>
            )}
            <span className={shell.metaLine}>
              {result.latencyMs} ms · {result.channelId}/{result.modelKey}
              {result.upstreamStatus != null
                ? ` · HTTP ${result.upstreamStatus}`
                : ''}
            </span>
          </div>
          <p className={styles.summary}>{result.summary}</p>
          {videoUrls.length > 0 ? (
            <>
              {videoUrls.map((url) => (
                <div key={url}>
                  <video
                    className={styles.player}
                    src={url}
                    controls
                    playsInline
                    preload="metadata"
                  />
                  <a
                    className={styles.videoLink}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title={url}
                  >
                    {url}
                  </a>
                </div>
              ))}
            </>
          ) : (
            <>
              <p className={styles.statusBlock}>
                {!result.ok
                  ? result.taskId && /超时|timeout/i.test(result.summary)
                    ? `异步任务已受理，轮询未完成 · taskId=${result.taskId}`
                    : result.taskId
                      ? `任务失败 · taskId=${result.taskId}`
                      : '调用失败'
                  : result.taskId
                    ? `异步任务已完成 · taskId=${result.taskId}（尚无播放 URL）`
                    : '已返回，但响应中无可播放 URL'}
              </p>
              <pre className={styles.preview}>
                {truncatePreview(result.responsePreview)}
              </pre>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
