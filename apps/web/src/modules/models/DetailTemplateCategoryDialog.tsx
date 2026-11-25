import { useEffect, useState } from 'react'
import type { DetailTemplateCategory } from '@vertexidea/shared'
import { Button, Dialog, Input, ModalConfirm, Trash } from '@vertexidea/ui'
import {
  createDetailTemplateCategory,
  deleteDetailTemplateCategory,
  fetchDetailTemplateCategories,
  renameDetailTemplateCategory,
} from '../../api/resources'
import styles from './models.module.css'

type PendingDelete = {
  id: string
  name: string
  templateCount: number
}

export function DetailTemplateCategoryDialog({
  open,
  token,
  onOpenChange,
  onChanged,
}: {
  open: boolean
  token: string
  onOpenChange: (open: boolean) => void
  onChanged?: () => void
}) {
  const [items, setItems] = useState<DetailTemplateCategory[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [pending, setPending] = useState<PendingDelete | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setError(null)
      setBusy(false)
      setNewName('')
      setEditingId(null)
      setEditingName('')
      setPending(null)
    }
  }

  useEffect(() => {
    if (!open || !token) return
    let cancel = false
    setLoading(true)
    void fetchDetailTemplateCategories(token)
      .then((data) => {
        if (!cancel) {
          setItems(data.categories)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : '加载分类失败')
      })
      .finally(() => {
        if (!cancel) setLoading(false)
      })
    return () => {
      cancel = true
    }
  }, [open, token])

  async function reload() {
    const data = await fetchDetailTemplateCategories(token)
    setItems(data.categories)
  }

  async function create() {
    const name = newName.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      await createDetailTemplateCategory(token, name, crypto.randomUUID())
      setNewName('')
      await reload()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setBusy(false)
    }
  }

  async function rename(id: string) {
    const name = editingName.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      await renameDetailTemplateCategory(token, id, name, crypto.randomUUID())
      setEditingId(null)
      setEditingName('')
      await reload()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '重命名失败')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pending || !token) {
      setPending(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await deleteDetailTemplateCategory(token, pending.id, crypto.randomUUID())
      setPending(null)
      await reload()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除分类失败')
      setPending(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        title="管理详情图分类"
        description="删除分类后，这个分类下的模板会变成未分类，模板本身不会删除。"
        onClose={() => {
          if (!busy && !pending) onOpenChange(false)
        }}
        size="md"
        footer={
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        }
      >
        <div className={styles.catManage}>
          <div className={styles.catAddRow}>
            <Input
              value={newName}
              maxLength={32}
              disabled={busy}
              placeholder="新分类名称"
              aria-label="新分类名称"
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void create()
                }
              }}
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busy || !newName.trim()}
              onClick={() => void create()}
            >
              新建
            </Button>
          </div>
          {error ? <p className={styles.errorText}>{error}</p> : null}
          {loading ? (
            <p className={styles.catHint}>加载中…</p>
          ) : items.length === 0 ? (
            <p className={styles.catHint}>还没有分类</p>
          ) : (
            <ul className={styles.catList}>
              {items.map((category) => (
                <li key={category.id} className={styles.catRow}>
                  {editingId === category.id ? (
                    <Input
                      value={editingName}
                      maxLength={32}
                      disabled={busy}
                      aria-label={`分类名称 ${category.name}`}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void rename(category.id)
                        }
                      }}
                    />
                  ) : (
                    <div className={styles.catInfo}>
                      <span className={styles.catName}>{category.name}</span>
                      <span className={styles.catMeta}>{category.templateCount} 个模板</span>
                    </div>
                  )}
                  <div className={styles.catActions}>
                    {editingId === category.id ? (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={busy || !editingName.trim()}
                        onClick={() => void rename(category.id)}
                      >
                        保存
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(category.id)
                          setEditingName(category.name)
                        }}
                      >
                        改名
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={`删除分类 ${category.name}`}
                      onClick={() =>
                        setPending({
                          id: category.id,
                          name: category.name,
                          templateCount: category.templateCount,
                        })
                      }
                    >
                      <Trash size={14} />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>
      <ModalConfirm
        open={pending != null}
        title="删除分类？"
        description={
          pending
            ? pending.templateCount > 0
              ? `「${pending.name}」下有 ${pending.templateCount} 个模板，会变成未分类，模板不会删除。`
              : `确定删除「${pending.name}」？`
            : ''
        }
        confirmLabel="删除"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!busy) setPending(null)
        }}
      />
    </>
  )
}
