import { useCallback, useEffect, useState } from 'react'
import type { AdminProxy, ProxyProbeResult } from '@vertexidea/shared'
import {
  Button,
  IconButton,
  Input,
  Plus,
  Refresh,
  Trash,
} from '@vertexidea/ui'
import {
  createAdminProxy,
  deleteAdminProxy,
  fetchAdminProxies,
  patchAdminProxy,
  postAdminProxiesProbe,
  postAdminProxyProbe,
} from '../../api/admin-proxies'
import { useApiGuard } from '../../hooks/useApiGuard'
import styles from './proxies.module.css'

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function endpointLabel(masked: string): string {
  try {
    const u = new URL(masked)
    const host = u.hostname || '—'
    const port = u.port || (u.protocol === 'https:' ? '443' : '80')
    return `${host}:${port}`
  } catch {
    return masked
  }
}

type Draft = {
  title: string
  proxyUrl: string
  enabled: boolean
  note: string
}

function draftFrom(row: AdminProxy): Draft {
  return {
    title: row.title,
    proxyUrl: '',
    enabled: row.enabled,
    note: row.note ?? '',
  }
}

type Compose = {
  title: string
  proxyUrl: string
  note: string
}

const EMPTY_COMPOSE: Compose = {
  title: '',
  proxyUrl: 'http://127.0.0.1:7897',
  note: '',
}

export function ProxiesPage() {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<AdminProxy[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const [compose, setCompose] = useState<Compose>(EMPTY_COMPOSE)
  const [probeById, setProbeById] = useState<
    Record<string, ProxyProbeResult | undefined>
  >({})
  const [createProbe, setCreateProbe] = useState<ProxyProbeResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAdminProxies(token)
      setItems(page.items)
      const next: Record<string, Draft> = {}
      for (const row of page.items) next[row.id] = draftFrom(row)
      setDrafts(next)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [onError, requireToken])

  useEffect(() => {
    void reload()
  }, [reload])

  const setDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? draftFrom(items.find((i) => i.id === id)!)),
        ...patch,
      },
    }))
  }

  const openCompose = () => {
    setComposing(true)
    setCompose(EMPTY_COMPOSE)
    setCreateProbe(null)
    setEditingId(null)
    setError(null)
  }

  const closeCompose = () => {
    setComposing(false)
    setCompose(EMPTY_COMPOSE)
    setCreateProbe(null)
  }

  const startEdit = (row: AdminProxy) => {
    setEditingId(row.id)
    setDrafts((prev) => ({ ...prev, [row.id]: draftFrom(row) }))
    setComposing(false)
    setError(null)
  }

  const cancelEdit = (row: AdminProxy) => {
    setEditingId(null)
    setDrafts((prev) => ({ ...prev, [row.id]: draftFrom(row) }))
  }

  const saveRow = async (row: AdminProxy) => {
    const draft = drafts[row.id]
    if (!draft) return
    setBusyId(row.id)
    try {
      const token = requireToken()
      const next = await patchAdminProxy(
        token,
        row.id,
        {
          title: draft.title.trim(),
          enabled: draft.enabled,
          note: draft.note.trim() || null,
          ...(draft.proxyUrl.trim()
            ? { proxyUrl: draft.proxyUrl.trim() }
            : {}),
        },
        newIdemKey('px'),
      )
      setItems((prev) => prev.map((p) => (p.id === row.id ? next : p)))
      setDrafts((prev) => ({ ...prev, [row.id]: draftFrom(next) }))
      setEditingId(null)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusyId(null)
    }
  }

  const removeRow = async (row: AdminProxy) => {
    if (!window.confirm(`删除「${row.title}」？已绑定渠道将改为直连。`)) return
    setBusyId(row.id)
    try {
      const token = requireToken()
      await deleteAdminProxy(token, row.id, newIdemKey('pxdel'))
      setItems((prev) => prev.filter((p) => p.id !== row.id))
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[row.id]
        return next
      })
      setProbeById((prev) => {
        const next = { ...prev }
        delete next[row.id]
        return next
      })
      if (editingId === row.id) setEditingId(null)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusyId(null)
    }
  }

  const probeRow = async (row: AdminProxy) => {
    const draft = drafts[row.id]
    setBusyId(`probe:${row.id}`)
    setError(null)
    try {
      const token = requireToken()
      const override = draft?.proxyUrl.trim() || undefined
      const result = await postAdminProxyProbe(token, row.id, override)
      setProbeById((prev) => ({ ...prev, [row.id]: result }))
    } catch (err) {
      const message = onError(err)
      setError(message)
      setProbeById((prev) => ({
        ...prev,
        [row.id]: {
          ok: false,
          detail: message,
          checkedAt: new Date().toISOString(),
        },
      }))
    } finally {
      setBusyId(null)
    }
  }

  const probeCreate = async () => {
    const proxyUrl = compose.proxyUrl.trim()
    if (!proxyUrl) {
      setError('请填写代理地址，例如 http://127.0.0.1:7897')
      return
    }
    setBusyId('__probe_create__')
    setError(null)
    try {
      const token = requireToken()
      setCreateProbe(await postAdminProxiesProbe(token, proxyUrl))
    } catch (err) {
      const message = onError(err)
      setError(message)
      setCreateProbe({
        ok: false,
        detail: message,
        checkedAt: new Date().toISOString(),
      })
    } finally {
      setBusyId(null)
    }
  }

  const createRow = async () => {
    const title = compose.title.trim()
    const proxyUrl = compose.proxyUrl.trim()
    if (!title || !proxyUrl) {
      setError('名称与代理地址均为必填')
      return
    }
    setBusyId('__create__')
    try {
      const token = requireToken()
      const created = await createAdminProxy(
        token,
        {
          title,
          proxyUrl,
          enabled: true,
          note: compose.note.trim() || null,
        },
        newIdemKey('pxnew'),
      )
      setItems((prev) =>
        [...prev, created].sort((a, b) => a.title.localeCompare(b.title)),
      )
      setDrafts((prev) => ({ ...prev, [created.id]: draftFrom(created) }))
      closeCompose()
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusyId(null)
    }
  }

  const renderProbe = (
    probe: ProxyProbeResult | undefined,
    probing: boolean,
  ) => {
    if (probing) {
      return (
        <div className={`${styles.probe} ${styles.probeMute}`}>
          <span className={styles.probeLabel}>检测中…</span>
        </div>
      )
    }
    if (!probe) {
      return (
        <div className={`${styles.probe} ${styles.probeMute}`}>
          <span className={styles.probeLabel}>尚未检测</span>
        </div>
      )
    }
    return (
      <div
        className={`${styles.probe} ${probe.ok ? styles.probeOk : styles.probeBad}`}
      >
        <span className={styles.probeLabel}>
          {probe.ok ? '连通正常' : '连通失败'}
          {probe.latencyMs != null ? ` · ${probe.latencyMs}ms` : ''}
        </span>
        {probe.detail ? (
          <span className={styles.probeDetail}>{probe.detail}</span>
        ) : null}
      </div>
    )
  }

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <div className={styles.meta}>
          <p className={styles.count}>
            {loading ? '加载中' : `${items.length} 个档案`}
          </p>
          <p className={styles.hint}>
            配置本地或远程 HTTP 代理，在渠道管理中选用
          </p>
        </div>
        <div className={styles.toolbarActions}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading || busyId != null}
            onClick={() => void reload()}
          />
          <Button
            type="button"
            size="sm"
            disabled={busyId != null || composing}
            leadingIcon={<Plus size={14} aria-hidden />}
            onClick={openCompose}
          >
            新建
          </Button>
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {composing ? (
        <section className={styles.compose} aria-label="新建代理">
          <div className={styles.composeGrid}>
            <label className={styles.field}>
              <span className={styles.label}>名称</span>
              <Input
                className={styles.fieldInput}
                value={compose.title}
                disabled={busyId != null}
                onChange={(e) =>
                  setCompose((c) => ({ ...c, title: e.target.value }))
                }
                placeholder="例如 本机 Clash"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>代理地址</span>
              <Input
                className={styles.fieldInput}
                value={compose.proxyUrl}
                disabled={busyId != null}
                onChange={(e) =>
                  setCompose((c) => ({ ...c, proxyUrl: e.target.value }))
                }
                placeholder="http://127.0.0.1:7897"
                autoComplete="off"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>备注</span>
              <Input
                className={styles.fieldInput}
                value={compose.note}
                disabled={busyId != null}
                onChange={(e) =>
                  setCompose((c) => ({ ...c, note: e.target.value }))
                }
                placeholder="可选"
              />
            </label>
          </div>
          <div className={styles.composeFoot}>
            {renderProbe(createProbe ?? undefined, busyId === '__probe_create__')}
            <div className={styles.composeActions}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busyId != null}
                onClick={closeCompose}
              >
                取消
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busyId != null}
                onClick={() => void probeCreate()}
              >
                {busyId === '__probe_create__' ? '检测中' : '检测连通'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busyId != null}
                onClick={() => void createRow()}
              >
                {busyId === '__create__' ? '保存中' : '保存'}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {loading ? (
        <p className={styles.stateBlock}>正在读取代理档案…</p>
      ) : items.length === 0 && !composing ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>还没有代理档案</p>
          <p className={styles.emptyBody}>
            新建一条指向本机或远程 HTTP 代理的地址，检测通过后可在渠道管理中绑定。
          </p>
          <Button
            type="button"
            size="sm"
            leadingIcon={<Plus size={14} aria-hidden />}
            onClick={openCompose}
          >
            新建代理
          </Button>
        </div>
      ) : (
        <div className={styles.list}>
          {items.map((row) => {
            const draft = drafts[row.id] ?? draftFrom(row)
            const editing = editingId === row.id
            const busy = busyId === row.id
            const probing = busyId === `probe:${row.id}`
            const probe = probeById[row.id]
            const dirty =
              draft.title.trim() !== row.title ||
              draft.enabled !== row.enabled ||
              (draft.note.trim() || '') !== (row.note ?? '') ||
              draft.proxyUrl.trim() !== ''

            return (
              <article
                key={row.id}
                className={`${styles.card} ${editing ? styles.cardEditing : ''}`}
              >
                <div className={styles.cardMain}>
                  <div className={styles.identity}>
                    <div className={styles.titleRow}>
                      <h3 className={styles.title}>{row.title}</h3>
                      <span
                        className={`${styles.statusPill} ${
                          row.enabled ? styles.statusOn : styles.statusOff
                        }`}
                      >
                        <span className={styles.statusDot} aria-hidden />
                        {row.enabled ? '启用' : '停用'}
                      </span>
                    </div>
                    <span className={styles.endpoint} title={row.proxyUrlMasked}>
                      {endpointLabel(row.proxyUrlMasked)}
                    </span>
                    {row.note ? (
                      <p className={styles.noteLine}>{row.note}</p>
                    ) : null}
                  </div>
                  <div className={styles.side}>
                    {renderProbe(probe, probing)}
                    <div className={styles.cardActions}>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy || probing}
                        onClick={() => void probeRow(row)}
                      >
                        {probing ? '…' : '检测'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy || probing}
                        onClick={() =>
                          editing ? cancelEdit(row) : startEdit(row)
                        }
                      >
                        {editing ? '收起' : '编辑'}
                      </Button>
                      <IconButton
                        icon={Trash}
                        aria-label={`删除 ${row.title}`}
                        iconSize={15}
                        disabled={busy || probing}
                        onClick={() => void removeRow(row)}
                      />
                    </div>
                  </div>
                </div>

                {editing ? (
                  <div className={styles.editor}>
                    <div className={styles.editorGrid}>
                      <label className={styles.field}>
                        <span className={styles.label}>名称</span>
                        <Input
                          className={styles.fieldInput}
                          value={draft.title}
                          disabled={busy || probing}
                          onChange={(e) =>
                            setDraft(row.id, { title: e.target.value })
                          }
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.label}>更换地址</span>
                        <Input
                          className={styles.fieldInput}
                          value={draft.proxyUrl}
                          disabled={busy || probing}
                          onChange={(e) =>
                            setDraft(row.id, { proxyUrl: e.target.value })
                          }
                          placeholder={row.proxyUrlMasked}
                          autoComplete="off"
                        />
                      </label>
                      <div className={styles.toggleField}>
                        <span className={styles.label}>状态</span>
                        <label className={styles.toggle}>
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            disabled={busy || probing}
                            onChange={(e) =>
                              setDraft(row.id, { enabled: e.target.checked })
                            }
                          />
                          <span>{draft.enabled ? '启用' : '停用'}</span>
                        </label>
                      </div>
                      <label className={styles.field}>
                        <span className={styles.label}>备注</span>
                        <Input
                          className={styles.fieldInput}
                          value={draft.note}
                          disabled={busy || probing}
                          onChange={(e) =>
                            setDraft(row.id, { note: e.target.value })
                          }
                          placeholder="可选"
                        />
                      </label>
                    </div>
                    <div className={styles.editorActions}>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy || probing}
                        onClick={() => cancelEdit(row)}
                      >
                        取消
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || probing || !dirty}
                        onClick={() => void saveRow(row)}
                      >
                        {busy ? '保存中' : '保存更改'}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
