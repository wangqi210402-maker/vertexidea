import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type {
  AdminDebugChatMessage,
  AdminModelDebugResult,
} from '@vertexidea/shared'
import { Button, IconButton, Textarea, Trash } from '@vertexidea/ui'
import type { TextChatDebugPanelProps } from '../types'
import styles from './textChat.module.css'

type ThreadTurn = {
  id: string
  role: 'user' | 'assistant'
  content: string
  pending?: boolean
  error?: boolean
  latencyMs?: number
  summary?: string
  responsePreview?: string
  ok?: boolean
}

function newKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function extractAssistantFallback(preview: string): string | undefined {
  const raw = preview.trim()
  if (!raw) return undefined
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return undefined
    const o = parsed as Record<string, unknown>
    const choices = o.choices
    if (Array.isArray(choices) && choices[0] && typeof choices[0] === 'object') {
      const message = (choices[0] as Record<string, unknown>).message
      if (message && typeof message === 'object') {
        const content = (message as Record<string, unknown>).content
        if (typeof content === 'string' && content.trim()) return content.trim()
      }
    }
    const candidates = o.candidates
    if (
      Array.isArray(candidates) &&
      candidates[0] &&
      typeof candidates[0] === 'object'
    ) {
      const content = (candidates[0] as Record<string, unknown>).content
      if (content && typeof content === 'object') {
        const parts = (content as Record<string, unknown>).parts
        if (Array.isArray(parts)) {
          const texts = parts
            .map((p) =>
              p &&
              typeof p === 'object' &&
              typeof (p as { text?: unknown }).text === 'string'
                ? (p as { text: string }).text
                : '',
            )
            .filter(Boolean)
          const joined = texts.join('').trim()
          if (joined) return joined
        }
      }
    }
  } catch {
    // non-JSON preview
  }
  return undefined
}

function resolveAssistantText(result: AdminModelDebugResult): string {
  if (result.assistantText?.trim()) return result.assistantText.trim()
  const fromPreview = extractAssistantFallback(result.responsePreview)
  if (fromPreview) return fromPreview
  return result.ok ? '(空回复)' : result.summary || '调用失败'
}

/**
 * TEXT modality smoke panel — multi-turn context via messages[], dense admin rows.
 * Catalog model picker lives on DebugWorkbench (shell); this panel owns the thread.
 */
export function TextChatDebugPanel({
  catalog,
  call,
}: TextChatDebugPanelProps) {
  const [systemOpen, setSystemOpen] = useState(false)
  const [systemPrompt, setSystemPrompt] = useState('')
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<ThreadTurn[]>([])
  const [rawOpenIds, setRawOpenIds] = useState<Record<string, boolean>>({})
  const [localError, setLocalError] = useState<string | null>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [turns])

  const { modelId, models, loading: catalogLoading } = catalog
  const busy = call.busy
  const canSend = Boolean(modelId) && draft.trim().length > 0 && !busy
  const bannerError = call.error || localError

  const clearThread = () => {
    if (busy) return
    setTurns([])
    setDraft('')
    setRawOpenIds({})
    setLocalError(null)
    call.clear()
  }

  const toggleRaw = (id: string) => {
    setRawOpenIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const send = async () => {
    const text = draft.trim()
    if (!modelId || !text || busy) return

    const userId = newKey('u')
    const assistantId = newKey('a')
    const userTurn: ThreadTurn = { id: userId, role: 'user', content: text }
    const pendingTurn: ThreadTurn = {
      id: assistantId,
      role: 'assistant',
      content: '调用中…',
      pending: true,
    }

    const messages: AdminDebugChatMessage[] = []
    const system = systemPrompt.trim()
    if (system) messages.push({ role: 'system', content: system })
    for (const t of turns) {
      if (t.pending || t.error) continue
      if (t.role !== 'user' && t.role !== 'assistant') continue
      messages.push({ role: t.role, content: t.content })
    }
    messages.push({ role: 'user', content: text })

    setDraft('')
    setLocalError(null)
    setTurns((prev) => [...prev, userTurn, pendingTurn])

    const result = await call.run(modelId, {
      messages,
      timeoutMs: 25_000,
    })

    if (!result) {
      const msg = '调用失败'
      setLocalError(msg)
      setTurns((prev) =>
        prev.map((t) =>
          t.id === assistantId
            ? {
                id: assistantId,
                role: 'assistant',
                content: msg,
                pending: false,
                error: true,
                ok: false,
                summary: msg,
              }
            : t,
        ),
      )
    } else {
      const assistantText = resolveAssistantText(result)
      setTurns((prev) =>
        prev.map((t) =>
          t.id === assistantId
            ? {
                id: assistantId,
                role: 'assistant',
                content: assistantText,
                pending: false,
                error: !result.ok,
                latencyMs: result.latencyMs,
                summary: result.summary,
                responsePreview: result.responsePreview,
                ok: result.ok,
              }
            : t,
        ),
      )
    }

    const el = document.getElementById('text-debug-composer')
    if (el instanceof HTMLTextAreaElement) el.focus()
  }

  const onComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    void send()
  }

  if (catalogLoading && models.length === 0) {
    return (
      <div className={styles.panel} data-modality="text">
        <p className={styles.stateBlock}>加载可路由文本模型…</p>
      </div>
    )
  }

  if (!catalogLoading && models.length === 0) {
    return (
      <div className={styles.panel} data-modality="text">
        <p className={styles.empty}>
          没有可路由的文本模型（需渠道启用、密钥已配、模型启用）
        </p>
      </div>
    )
  }

  return (
    <div className={styles.panel} data-modality="text">
      <div className={styles.toolbar}>
        <div className={styles.toolbarActions}>
          <IconButton
            icon={Trash}
            aria-label="清空线程"
            iconSize={16}
            disabled={busy || (turns.length === 0 && !draft)}
            onClick={clearThread}
          />
        </div>
      </div>

      <div className={styles.systemBlock}>
        <button
          type="button"
          className={styles.systemToggle}
          onClick={() => setSystemOpen((v) => !v)}
        >
          {systemOpen ? '收起 system' : '可选 system'}
          {systemPrompt.trim() ? ' · 已设置' : ''}
        </button>
        {systemOpen ? (
          <Textarea
            className={styles.systemInput}
            id="text-debug-system"
            rows={2}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            disabled={busy}
            placeholder="可选 system 指令，会随 messages[] 一并发送"
          />
        ) : null}
      </div>

      {bannerError ? (
        <p className={styles.errorBanner} role="alert">
          {bannerError}
        </p>
      ) : null}

      <div className={styles.thread} ref={threadRef} aria-live="polite">
        {turns.length === 0 ? (
          <p className={styles.emptyThread}>
            空线程。选择上方模型后发送消息以探测多轮上下文。
          </p>
        ) : (
          turns.map((t) => (
            <div
              key={t.id}
              className={[
                styles.row,
                t.pending ? styles.rowPending : '',
                t.error ? styles.rowError : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span
                className={[
                  styles.role,
                  t.role === 'user' ? styles.roleUser : styles.roleAssistant,
                ].join(' ')}
              >
                {t.role}
              </span>
              <div className={styles.body}>
                <p className={t.pending ? styles.contentMute : styles.content}>
                  {t.content}
                </p>
                {t.role === 'assistant' && !t.pending ? (
                  <div className={styles.turnExtras}>
                    <div className={styles.turnMeta}>
                      <span className={t.ok ? styles.turnOk : styles.turnBad}>
                        {t.ok ? 'OK' : 'ERR'}
                      </span>
                      {t.summary ? (
                        <span className={styles.turnSummary}>{t.summary}</span>
                      ) : null}
                      {t.responsePreview ? (
                        <button
                          type="button"
                          className={styles.rawToggle}
                          onClick={() => toggleRaw(t.id)}
                        >
                          {rawOpenIds[t.id] ? '收起 raw' : 'raw'}
                        </button>
                      ) : null}
                    </div>
                    {rawOpenIds[t.id] && t.responsePreview ? (
                      <pre className={styles.turnPreview}>
                        {t.responsePreview}
                      </pre>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <span className={styles.latency}>
                {t.latencyMs != null ? `${t.latencyMs} ms` : ''}
              </span>
            </div>
          ))
        )}
      </div>

      <div className={styles.composer}>
        <div className={styles.composerRow}>
          <Textarea
            className={styles.composerInput}
            id="text-debug-composer"
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onComposerKeyDown}
            disabled={busy || !modelId}
            placeholder="输入消息…"
          />
          <Button
            variant="primary"
            disabled={!canSend}
            onClick={() => void send()}
          >
            {busy ? '发送中…' : '发送'}
          </Button>
        </div>
        <p className={styles.composerHint}>
          Enter 发送 · Shift+Enter 换行 · 经 messages[] 回放完整线程
        </p>
      </div>
    </div>
  )
}
