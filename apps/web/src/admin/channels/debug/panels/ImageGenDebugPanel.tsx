import { useEffect, useMemo, useState } from 'react'
import type {
  AdminModelDebugRequest,
  AdminModelDebugResult,
} from '@vertexidea/shared'
import {
  defaultImageAspectRatio,
  defaultImageResolution,
  defaultImageSize,
  parseImageCapabilities,
  resolveImageWireParams,
} from '@vertexidea/shared'
import { Button, Field, Input, Select, Textarea } from '@vertexidea/ui'
import type { ImageGenDebugPanelProps } from '../types'
import shell from '../debug.module.css'
import styles from './imageGen.module.css'

const HISTORY_MAX = 12
const PREVIEW_UI_MAX = 2400
/** Async poll budget — server clamps image to ≤180s (default 90s). */
const IMAGE_TIMEOUT_MS = 90_000

type HistoryEntry = {
  id: string
  at: number
  modelLabel: string
  prompt: string
  size: string
  aspectRatio: string
  resolution: string
  seed: number | null
  imageUrls: string[]
  result: AdminModelDebugResult
}

function newKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function looksLikeImageUrl(value: string): boolean {
  if (value.startsWith('data:image/')) return true
  if (!/^https?:\/\//i.test(value)) return false
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(value)) return true
  // Upstream CDNs often omit extensions; keep http(s) under image-ish keys.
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
    if (/^(b64_json|b64|base64)$/i.test(keyHint) && trimmed.length > 64) {
      into.add(
        trimmed.startsWith('data:')
          ? trimmed
          : `data:image/png;base64,${trimmed}`,
      )
      return
    }
    if (/url|image|uri|src/i.test(keyHint) && looksLikeImageUrl(trimmed)) {
      into.add(trimmed)
      return
    }
    if (
      trimmed.startsWith('data:image/') ||
      /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(trimmed)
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

/** Pull image URL / data-URI candidates from debug responsePreview. */
export function extractImageUrls(responsePreview: string): string[] {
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
    if (looksLikeImageUrl(cleaned)) found.add(cleaned)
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

/** Parse optional seed string → number, or null when empty / invalid. */
function parseSeedInput(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (!/^\d+$/.test(trimmed)) return 'invalid'
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n < 0 || n > 2_147_483_647) return 'invalid'
  return Math.trunc(n)
}

function buildImageBody(
  prompt: string,
  wire: { size?: string; aspectRatio?: string; resolution?: string },
  seed: number | null,
): AdminModelDebugRequest {
  const body: AdminModelDebugRequest = {
    prompt,
    timeoutMs: IMAGE_TIMEOUT_MS,
  }
  if (wire.size) body.size = wire.size
  if (wire.aspectRatio) {
    body.aspectRatio = wire.aspectRatio
    body.aspect = wire.aspectRatio
  }
  if (wire.resolution) body.resolution = wire.resolution
  if (seed != null) body.seed = seed
  return body
}

/**
 * IMAGE modality smoke panel — size/aspect/resolution from selected model
 * capabilities (catalog), not hardcoded OpenAI WxH lists.
 * Shell owns ModelPicker; this panel owns composer / params / image stage.
 */
export function ImageGenDebugPanel({
  catalog,
  call,
}: ImageGenDebugPanelProps) {
  const { selected, modelId } = catalog
  const busy = call.busy

  const caps = useMemo(
    () => parseImageCapabilities(selected?.capabilities),
    [selected?.capabilities],
  )
  const aspectOptions = caps.aspectRatios ?? []
  const resolutionOptions = caps.resolutions ?? []
  const sizeOptions = caps.sizes ?? []
  const seedSupported = caps.seed === true

  const [prompt, setPrompt] = useState('')
  const [aspectRatio, setAspectRatio] = useState('')
  const [resolution, setResolution] = useState('')
  const [size, setSize] = useState('')
  const [seedInput, setSeedInput] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [result, setResult] = useState<AdminModelDebugResult | null>(null)
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null)

  useEffect(() => {
    setAspectRatio(defaultImageAspectRatio(caps))
    setResolution(defaultImageResolution(caps))
    setSize(defaultImageSize(caps))
    if (!seedSupported) setSeedInput('')
  }, [modelId, caps, seedSupported])

  const promptReady = prompt.trim().length > 0
  const canGenerate = Boolean(modelId) && promptReady && !busy

  const showEntry = (entry: HistoryEntry) => {
    setActiveHistoryId(entry.id)
    setResult(entry.result)
    setImageUrls(entry.imageUrls)
    setPrompt(entry.prompt)
    setSize(entry.size)
    setAspectRatio(entry.aspectRatio)
    setResolution(entry.resolution)
    setSeedInput(entry.seed != null ? String(entry.seed) : '')
    setLocalError(null)
  }

  const runGenerate = async () => {
    if (!modelId || !promptReady || busy) return
    const trimmed = prompt.trim()
    const seed = seedSupported ? parseSeedInput(seedInput) : null
    if (seed === 'invalid') {
      setLocalError('seed 须为 0～2147483647 的整数；留空则不传')
      return
    }

    setLocalError(null)
    setResult(null)
    setImageUrls([])
    setActiveHistoryId(null)

    const wire = resolveImageWireParams(caps, {
      aspectRatio,
      resolution,
      size,
    })

    const next = await call.run(
      modelId,
      buildImageBody(trimmed, wire, seed),
    )

    if (!next) {
      setLocalError(call.error ?? '调用失败')
      return
    }

    // Transport succeeded; clear local composer errors. Upstream poll fail
    // is carried on next.ok / next.summary (not call.error).
    setLocalError(null)

    const urls = extractImageUrls(next.responsePreview)
    setResult(next)
    setImageUrls(urls)
    const entry: HistoryEntry = {
      id: newKey('hist'),
      at: Date.now(),
      modelLabel: selected
        ? `${selected.channelTitle} · ${selected.label}`
        : next.modelKey,
      prompt: trimmed,
      size: wire.size ?? '',
      aspectRatio: wire.aspectRatio ?? '',
      resolution: wire.resolution ?? '',
      seed,
      imageUrls: urls,
      result: next,
    }
    setActiveHistoryId(entry.id)
    setHistory((prev) => [entry, ...prev].slice(0, HISTORY_MAX))
  }

  return (
    <div className={shell.panelSlot} data-modality="image">
      <div className={shell.panelForm}>
        <Field label="Prompt" htmlFor="image-debug-prompt">
          <Textarea
            id="image-debug-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={busy}
            placeholder="描述要生成的画面…"
            required
          />
        </Field>

        <div className={styles.paramRow}>
          {aspectOptions.length > 0 ? (
            <Field label="Aspect" htmlFor="image-debug-aspect">
              <Select
                id="image-debug-aspect"
                placement="auto"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                disabled={busy || !modelId}
              >
                {aspectOptions.map((ar) => (
                  <option key={ar} value={ar}>
                    {ar}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          {resolutionOptions.length > 0 ? (
            <Field label="Resolution" htmlFor="image-debug-resolution">
              <Select
                id="image-debug-resolution"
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

          {sizeOptions.length > 0 ? (
            <Field label="Size" htmlFor="image-debug-size">
              <Select
                id="image-debug-size"
                placement="auto"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                disabled={busy || !modelId}
              >
                {sizeOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>

        {seedSupported ? (
          <Field label="Seed" htmlFor="image-debug-seed">
            <Input
              id="image-debug-seed"
              type="text"
              inputMode="numeric"
              pattern="\d*"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              disabled={busy}
              placeholder="留空不传"
              autoComplete="off"
            />
          </Field>
        ) : null}

        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={!canGenerate}
            onClick={() => void runGenerate()}
          >
            {busy ? '查询任务中…' : '生成'}
          </Button>
        </div>
      </div>

      {busy ? (
        <p className={styles.pendingText} aria-live="polite">
          查询任务中…服务端正在轮询上游 task，完成后返回图片 URL
        </p>
      ) : null}

      {localError ? <p className={styles.errorText}>{localError}</p> : null}

      {call.error && !localError ? (
        <p className={styles.errorText}>{call.error}</p>
      ) : null}

      {history.length > 0 ? (
        <div className={styles.history}>
          <p className={styles.historyLabel}>本次会话探测记录</p>
          <div className={styles.historyStrip} role="list">
            {history.map((entry) => {
              const thumb = entry.imageUrls[0]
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
                  title={`${entry.prompt} · ${[
                    entry.aspectRatio,
                    entry.resolution,
                    entry.size,
                  ]
                    .filter(Boolean)
                    .join(' · ')}${
                    entry.seed != null ? ` · seed ${entry.seed}` : ''
                  }`}
                >
                  {thumb ? (
                    <img
                      className={styles.historyThumb}
                      src={thumb}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className={styles.historyThumbEmpty}>
                      {entry.result.ok ? '无图' : '失败'}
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
            ) : null}
            <span className={shell.metaLine}>
              {result.latencyMs} ms · {result.channelId}/{result.modelKey}
              {result.upstreamStatus != null
                ? ` · HTTP ${result.upstreamStatus}`
                : ''}
            </span>
          </div>
          <p className={styles.summary}>{result.summary}</p>

          {imageUrls.length > 0 ? (
            <div className={styles.stage} aria-label="生成结果舞台">
              {imageUrls.map((url) => (
                <figure key={url} className={styles.stageFigure}>
                  <img
                    src={url}
                    alt="debug output"
                    referrerPolicy="no-referrer"
                  />
                  <a
                    className={styles.stageLink}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title={url}
                  >
                    {url.startsWith('data:') ? 'data URI' : url}
                  </a>
                </figure>
              ))}
            </div>
          ) : (
            <pre className={styles.preview}>
              {truncatePreview(result.responsePreview)}
            </pre>
          )}
        </div>
      ) : null}
    </div>
  )
}
