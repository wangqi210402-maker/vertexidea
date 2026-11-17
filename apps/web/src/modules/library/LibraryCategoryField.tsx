import { useEffect, useState } from 'react'
import type { LibraryCategory, LibraryCategoryKind } from '@vertexidea/shared'
import { Button, Field, Input, Select } from '@vertexidea/ui'
import {
  createLibraryCategory,
  fetchLibraryCategories,
} from '../../api/library'
import styles from './library.module.css'

type Props = {
  token: string
  kind: LibraryCategoryKind
  value: string | null
  disabled?: boolean
  formId: string
  mark?: 'optional' | 'required'
  onChange: (categoryId: string | null) => void
  /** Called after categories list mutates (inline create). */
  onCategoriesChanged?: () => void
}

/**
 * Optional category picker for create/edit: 无分类 + list + inline create.
 */
export function LibraryCategoryField({
  token,
  kind,
  value,
  disabled = false,
  formId,
  mark,
  onChange,
  onCategoriesChanged,
}: Props) {
  const [items, setItems] = useState<LibraryCategory[]>([])
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchLibraryCategories(token, kind)
      .then((data) => {
        if (!cancelled) setItems(data.items)
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
    return () => {
      cancelled = true
    }
  }, [token, kind])

  async function handleCreate() {
    const name = draft.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      const created = await createLibraryCategory(
        token,
        { kind, name },
        crypto.randomUUID(),
      )
      setItems((prev) =>
        [...prev, created].sort(
          (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
        ),
      )
      onChange(created.id)
      setDraft('')
      setCreating(false)
      onCategoriesChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Field
      label={
        mark ? (
          <>
            分类
            <span className={mark === 'required' ? styles.markRequired : styles.markOptional}>
              {mark === 'required' ? '必填' : '可选'}
            </span>
          </>
        ) : (
          '分类'
        )
      }
      htmlFor={`${formId}-category`}
    >
      <Select
        id={`${formId}-category`}
        value={value ?? ''}
        disabled={disabled || busy}
        onChange={(e) => {
          const next = e.target.value
          onChange(next ? next : null)
        }}
      >
        <option value="">无分类</option>
        {items.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

      {creating ? (
        <div className={styles.catInlineCreate}>
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="新分类名称"
            disabled={disabled || busy}
            aria-label="新分类名称"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void handleCreate()
              }
              if (e.key === 'Escape') {
                setCreating(false)
                setDraft('')
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={disabled || busy || !draft.trim()}
            onClick={() => void handleCreate()}
          >
            确认
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || busy}
            onClick={() => {
              setCreating(false)
              setDraft('')
            }}
          >
            取消
          </Button>
        </div>
      ) : (
        <button
          type="button"
          className={styles.catInlineLink}
          disabled={disabled || busy}
          onClick={() => setCreating(true)}
        >
          新建分类
        </button>
      )}

      {error ? <p className={styles.flash}>{error}</p> : null}
    </Field>
  )
}
