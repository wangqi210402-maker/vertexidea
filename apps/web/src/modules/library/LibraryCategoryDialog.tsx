import { useEffect, useState } from 'react'
import type { LibraryCategory, LibraryCategoryKind } from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Input,
  ModalConfirm,
  Trash,
} from '@vertexidea/ui'
import {
  createLibraryCategory,
  deleteLibraryCategory,
  fetchLibraryCategories,
} from '../../api/library'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  kind: LibraryCategoryKind
  onOpenChange: (open: boolean) => void
  onChanged?: () => void
}

type PendingDelete = {
  id: string
  name: string
  assetCount: number
}

const KIND_LABEL: Record<LibraryCategoryKind, string> = {
  model: '模特',
  garment: '服装',
  scene: '场景',
}

export function LibraryCategoryDialog({
  open,
  token,
  kind,
  onOpenChange,
  onChanged,
}: Props) {
  const [items, setItems] = useState<LibraryCategory[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [pending, setPending] = useState<PendingDelete | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setError(null)
      setBusy(false)
      setNewName('')
      setPending(null)
    }
  }

  useEffect(() => {
    if (!open || !token) return
    let cancelled = false
    setLoading(true)
    void fetchLibraryCategories(token, kind)
      .then((data) => {
        if (!cancelled) {
          setItems(data.items)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载分类失败')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token, kind])

  async function reload() {
    const data = await fetchLibraryCategories(token, kind)
    setItems(data.items)
  }

  async function handleCreate() {
    const name = newName.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      await createLibraryCategory(
        token,
        { kind, name },
        crypto.randomUUID(),
      )
      setNewName('')
      await reload()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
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
      await deleteLibraryCategory(token, pending.id, crypto.randomUUID())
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
        title={`管理${KIND_LABEL[kind]}分类`}
        description="删除分类后，下属资产改为未分类，资产本身不会删除"
        onClose={() => !busy && !pending && onOpenChange(false)}
        size="md"
        footer={
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            关闭
          </Button>
        }
      >
        <div className={styles.catManage}>
          <div className={styles.catAddRow}>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="新分类名称"
              aria-label="新分类名称"
              disabled={busy}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void handleCreate()
                }
              }}
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busy || !newName.trim()}
              onClick={() => void handleCreate()}
            >
              新建
            </Button>
          </div>

          {error ? <p className={styles.flash}>{error}</p> : null}

          {loading ? (
            <p className={styles.catHint}>加载中…</p>
          ) : items.length === 0 ? (
            <p className={styles.catHint}>还没有分类</p>
          ) : (
            <ul className={styles.catList}>
              {items.map((cat) => (
                <li key={cat.id} className={styles.catRow}>
                  <div className={styles.catInfo}>
                    <span className={styles.catName}>{cat.name}</span>
                    <span className={styles.catMeta}>
                      {cat.assetCount} 个资产
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    aria-label={`删除分类 ${cat.name}`}
                    onClick={() =>
                      setPending({
                        id: cat.id,
                        name: cat.name,
                        assetCount: cat.assetCount,
                      })
                    }
                  >
                    <Trash size={14} />
                  </Button>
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
            ? pending.assetCount > 0
              ? `「${pending.name}」下有 ${pending.assetCount} 个资产，将改为未分类，资产不会删除。`
              : `确定删除「${pending.name}」？`
            : ''
        }
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !busy && setPending(null)}
      />
    </>
  )
}
