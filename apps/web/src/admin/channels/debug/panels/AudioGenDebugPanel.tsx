import { useState } from 'react'
import type { AdminModelDebugResult } from '@vertexidea/shared'
import { Button, Field, Textarea } from '@vertexidea/ui'
import type { AudioGenDebugPanelProps } from '../types'
import shell from '../debug.module.css'
import styles from './audioGen.module.css'

const HISTORY_MAX = 12
const PREVIEW_UI_MAX = 2400
/** Server clamps audio debug to ≤60s. */
const AUDIO_TIMEOUT_MS = 60_000

type HistoryEntry = {
  id: string
  at: number
  modelLabel: string
  prompt: string
  audioUrls: string[]
  result: AdminModelDebugResult
}

function newKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function looksLikeAudioUrl(value: string): boolean {
  if (value.startsWith('data:audio/')) return true
  if (!/^https?:\/\//i.test(value)) return false
  if (/\.(mp3|wav|m4a|aac|ogg|flac|opus|webm)(\?|#|$)/i.test(value)) return true
  return /\/audio|\/tts|\/voice|\/sound/i.test(value)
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
      /url|audio|uri|src|voice|tts|sound|file/i.test(keyHint) &&
      (looksLikeAudioUrl(trimmed) || /^https?:\/\//i.test(trimmed))
    ) {
      if (looksLikeAudioUrl(trimmed) || /url|audio|voice|tts/i.test(keyHint)) {
        into.add(trimmed)
      }
      return
    }
    if (
      trimmed.startsWith('data:audio/') ||
      /^https?:\/\/.+\.(mp3|wav|m4a|aac|ogg|flac|opus)(\?|#|$)/i.test(trimmed)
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

/** Pull playable audio URL candidates from debug responsePreview. */
export function extractAudioUrls(responsePreview: string): string[] {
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
    if (looksLikeAudioUrl(cleaned)) found.add(cleaned)
  }

  const dataRe = /data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi
  while ((match = dataRe.exec(raw)) !== null) {
    found.add(match[0])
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

function honestStatusLabel(
  result: AdminModelDebugResult,
  hasUrl: boolean,
): string {
  if (!result.ok) return '调用失败'
  if (hasUrl) return '成功'
  if (result.taskId) {
    if (/超时|timeout/i.test(result.summary)) {
      return `异步任务已受理，轮询未完成 · taskId=${result.taskId}`
    }
    return `异步任务已创建 · taskId=${result.taskId}（尚无播放 URL）`
  }
  return '已返回，但响应中无可播放音频 URL（不完整）'
}

function resultChromeClass(
  result: AdminModelDebugResult,
  hasUrl: boolean,
): string {
  if (!result.ok) return styles.resultBad || ''
  if (!hasUrl) return styles.resultIncomplete || ''
  return styles.resultOk || ''
}

/**
 * AUDIO modality debug — independent TTS / modality=audio probe only.
 * Shell owns ModelPicker + empty-catalog redirect to Video「开声音」
 * (CHANNELS.md: generateAudio on the same video row, never a second audio model).
 * This panel owns composer / player / session attempt feed.
 */
export function AudioGenDebugPanel({
  catalog,
  call,
}: AudioGenDebugPanelProps) {
  const { selected, modelId, models, loading: catalogLoading } = catalog
  const busy = call.busy

  const [prompt, setPrompt] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [viewResult, setViewResult] = useState<AdminModelDebugResult | null>(
    null,
  )
  const [audioUrls, setAudioUrls] = useState<string[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null)

  const promptReady = prompt.trim().length > 0
  const canGenerate = Boolean(modelId) && promptReady && !busy

  const showEntry = (entry: HistoryEntry) => {
    setActiveHistoryId(entry.id)
    setViewResult(entry.result)
    setAudioUrls(entry.audioUrls)
    setPrompt(entry.prompt)
    setLocalError(null)
  }

  const runGenerate = async () => {
    if (!modelId || !promptReady || busy) return
    const trimmed = prompt.trim()
    setLocalError(null)
    setViewResult(null)
    setAudioUrls([])
    setActiveHistoryId(null)

    const next = await call.run(modelId, {
      prompt: trimmed,
      timeoutMs: AUDIO_TIMEOUT_MS,
    })

    if (!next) {
      setLocalError(call.error ?? '调用失败')
      return
    }

    const urls = extractAudioUrls(next.responsePreview)
    setViewResult(next)
    setAudioUrls(urls)
    const entry: HistoryEntry = {
      id: newKey('hist'),
      at: Date.now(),
      modelLabel: selected
        ? `${selected.channelTitle} · ${selected.label}`
        : next.modelKey,
      prompt: trimmed,
      audioUrls: urls,
      result: next,
    }
    setActiveHistoryId(entry.id)
    setHistory((prev) => [entry, ...prev].slice(0, HISTORY_MAX))
  }

  // Shell ModelPicker owns loading + empty (incl. generateAudio → Video redirect).
  if (catalogLoading || models.length === 0) return null

  return (
    <div className={shell.panelSlot} data-modality="audio">
      <div className={shell.panelForm}>
        <Field label="脚本 / 旁白" htmlFor="audio-debug-prompt">
          <Textarea
            id="audio-debug-prompt"
            rows={5}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={busy}
            placeholder="输入要合成的旁白或脚本…"
            required
          />
        </Field>

        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={!canGenerate}
            onClick={() => void runGenerate()}
          >
            {busy ? '生成中…' : '生成'}
          </Button>
        </div>
      </div>

      {localError ? <p className={styles.errorText}>{localError}</p> : null}

      {history.length > 0 ? (
        <div className={styles.history}>
          <p className={styles.historyLabel}>本次会话记录</p>
          <div className={styles.historyStrip} role="list">
            {history.map((entry) => {
              const active = entry.id === activeHistoryId
              const hasUrl = entry.audioUrls.length > 0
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
                  <span className={styles.historyPrompt}>{entry.prompt}</span>
                  <span
                    className={`${styles.historyMeta} ${
                      !entry.result.ok
                        ? styles.historyBad
                        : hasUrl
                          ? styles.historyOk
                          : styles.historyIncomplete
                    }`}
                  >
                    {!entry.result.ok
                      ? 'ERR'
                      : hasUrl
                        ? 'OK'
                        : '未完'}{' '}
                    · {formatTime(entry.at)}
                    {hasUrl ? ' · 音频' : ''}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {viewResult ? (
        <div className={resultChromeClass(viewResult, audioUrls.length > 0)}>
          <div className={styles.resultHead}>
            <strong>
              {honestStatusLabel(viewResult, audioUrls.length > 0)}
            </strong>
            <span className={styles.metaLine}>
              {viewResult.latencyMs} ms · {viewResult.channelId}/
              {viewResult.modelKey}
              {viewResult.taskId ? ` · task ${viewResult.taskId}` : ''}
              {viewResult.upstreamStatus != null
                ? ` · HTTP ${viewResult.upstreamStatus}`
                : ''}
            </span>
          </div>
          <p className={styles.summary}>{viewResult.summary}</p>

          {audioUrls.length > 0 ? (
            <div className={styles.playerBlock}>
              {audioUrls.map((url) => (
                <div key={url}>
                  <audio
                    className={styles.player}
                    controls
                    preload="metadata"
                    src={url}
                  >
                    当前浏览器无法播放该音频
                  </audio>
                  <a
                    className={styles.audioLink}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    title={url}
                  >
                    {url.startsWith('data:') ? 'data URI' : url}
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <>
              <p className={styles.note}>
                JSON / 任务受理不是可播放音频。下方 preview 仅供运维诊断，勿当作假成功。
              </p>
              <pre className={styles.preview}>
                {truncatePreview(viewResult.responsePreview)}
              </pre>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
