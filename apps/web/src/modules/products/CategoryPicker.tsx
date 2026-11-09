import { useCallback, useEffect, useState } from 'react'
import type { ProductCategory } from '@vertexidea/shared'
import { Button, Input, Select, Trash, cx } from '@vertexidea/ui'
import {
  createProductCategory,
  deleteProductCategory,
  fetchProductCategories,
} from '../../api/resources'
import styles from './products.module.css'

type Props = {
  token: string
  value: string
  onChange: (name: string) => void
  onError?: (message: string) => void
  className?: string
  /** Show delete control for the selected brand. Off by default. */
  allowDelete?: boolean
}

export function CategoryPicker({
  token,
  value,
  onChange,
  onError,
  className,
  allowDelete = false,
}: Props) {
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    if (!token) return
    try {
      const data = await fetchProductCategories(token)
      setCategories(data.items)
      if (!value && data.items[0]) onChange(data.items[0].name)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '加载品牌失败')
    }
  }, [token, value, onChange, onError])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleAdd() {
    const name = draft.trim()
    if (!name || !token) return
    setBusy(true)
    try {
      const created = await createProductCategory(
        token,
        { name },
        crypto.randomUUID(),
      )
      setCategories((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created],
      )
      onChange(created.name)
      setDraft('')
      setAdding(false)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '新增品牌失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(cat: ProductCategory) {
    if (!token) return
    if (!window.confirm(`确定删除品牌「${cat.name}」？`)) return
    setBusy(true)
    try {
      await deleteProductCategory(token, cat.id, crypto.randomUUID())
      setCategories((prev) => prev.filter((c) => c.id !== cat.id))
      if (value === cat.name) {
        const next = categories.find((c) => c.id !== cat.id)
        onChange(next?.name ?? '')
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '删除品牌失败')
    } finally {
      setBusy(false)
    }
  }

  if (adding) {
    return (
      <div className={cx(styles.brandPicker, className)}>
        <div className={styles.brandAddRow}>
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="新品牌名称"
            aria-label="新增品牌"
            disabled={busy}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void handleAdd()
              }
              if (e.key === 'Escape') {
                setAdding(false)
                setDraft('')
              }
            }}
          />
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || !draft.trim()}
            onClick={() => void handleAdd()}
          >
            添加
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setAdding(false)
              setDraft('')
            }}
          >
            取消
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className={cx(styles.brandPicker, className)}>
      <div className={styles.brandSelectRow}>
        <Select
          className={styles.brandSelect}
          aria-label="品牌"
          value={value}
          disabled={busy}
          placement="top"
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">选择品牌</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </Select>
        <button
          type="button"
          className={styles.brandCreateBtn}
          disabled={busy}
          onClick={() => setAdding(true)}
        >
          新建
        </button>
        {allowDelete && value ? (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            aria-label="删除当前品牌"
            onClick={() => {
              const cat = categories.find((c) => c.name === value)
              if (cat) void handleDelete(cat)
            }}
          >
            <Trash size={14} />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
