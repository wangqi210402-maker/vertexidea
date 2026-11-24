import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DEFAULT_IMAGEGEN_SHORTCUTS,
  parseImagegenShortcutIds,
  type ImagegenShortcutFeatureId,
} from '@vertexidea/shared'
import { Button, ChevronLeft, ChevronRight, Dialog, IconButton, cx } from '@vertexidea/ui'
import { updateMe } from '../../../api/me'
import { useAuth } from '../../../auth/AuthContext'
import { useApiGuard } from '../../../hooks/useApiGuard'
import styles from '../imagegen.module.css'
import { IMAGEGEN_WORKFLOWS, workflowById } from './catalog'
import { cycleShortcutSlot, replaceShortcutSlot } from './slots'

type Props = {
  pins: readonly ImagegenShortcutFeatureId[]
  onClose: () => void
  onUse: (id: ImagegenShortcutFeatureId) => void
}

function sameOrder(
  a: readonly ImagegenShortcutFeatureId[],
  b: readonly ImagegenShortcutFeatureId[],
): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

export function WorkflowMoreDialog({ pins, onClose, onUse }: Props) {
  const { user, setUser } = useAuth()
  const { requireToken, onError } = useApiGuard()
  const [draft, setDraft] = useState<ImagegenShortcutFeatureId[]>(() => [
    ...pins,
  ])
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = !sameOrder(draft, pins)
  const valid = parseImagegenShortcutIds(draft) != null
  const atDefault = sameOrder(draft, DEFAULT_IMAGEGEN_SHORTCUTS)

  function restore() {
    if (pending) return
    setDraft([...DEFAULT_IMAGEGEN_SHORTCUTS])
    setEditIndex(null)
    setError(null)
  }

  function cycle(index: number, dir: -1 | 1) {
    if (pending) return
    setDraft((prev) => cycleShortcutSlot(prev, index, dir))
  }

  function assign(id: ImagegenShortcutFeatureId) {
    if (editIndex == null || pending) return
    const index = editIndex
    setDraft((prev) => replaceShortcutSlot(prev, index, id))
  }

  function pick(id: ImagegenShortcutFeatureId) {
    if (editIndex != null) {
      assign(id)
      return
    }
    onUse(id)
  }

  async function save() {
    const parsed = parseImagegenShortcutIds(draft)
    if (!parsed) {
      setError('快捷栏需要 4 个不同的功能')
      return
    }
    if (!user) {
      try {
        requireToken()
      } catch (err) {
        setError(onError(err))
      }
      return
    }
    const previous = user
    setPending(true)
    setError(null)
    setUser({ ...previous, imagegenShortcutIds: parsed })
    try {
      const me = await updateMe(
        requireToken(),
        { imagegenShortcutIds: parsed },
        crypto.randomUUID(),
      )
      setUser(me)
      onClose()
    } catch (err) {
      setUser(previous)
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  // Portal past shell page-transition `transform` (vi-fade-up forwards):
  // shared Dialog uses position:fixed without its own portal.
  return createPortal(
    <Dialog
      open
      size="lg"
      title="更多功能"
      onClose={onClose}
      footer={
        <div className={styles.moreFooter}>
          <Button
            variant="ghost"
            disabled={pending || atDefault}
            onClick={restore}
          >
            恢复默认布局
          </Button>
          <Button
            variant="primary"
            disabled={!dirty || !valid || pending}
            onClick={() => void save()}
          >
            {pending ? '保存中' : '保存快捷栏'}
          </Button>
        </div>
      }
    >
      <section className={styles.moreSection} aria-label="快捷栏">
        <h3 className={styles.moreTitle}>快捷栏</h3>
        {!valid ? <p className={styles.moreHint}>有两格相同</p> : null}
        <div className={styles.shortcutRow} role="list">
          {draft.map((id, index) => {
            const item = workflowById(id)
            const editing = editIndex === index
            return (
              <div key={index} className={styles.shortcutSlot} role="listitem">
                <button
                  type="button"
                  className={cx(
                    styles.shortcutPick,
                    editing && styles.shortcutPickOn,
                  )}
                  aria-pressed={editing}
                  disabled={pending}
                  onClick={() => setEditIndex(editing ? null : index)}
                >
                  <span className={styles.shortcutIndex}>{index + 1}</span>
                  <span className={styles.shortcutName}>{item?.label}</span>
                </button>
                <span className={styles.shortcutMoves}>
                  <IconButton
                    icon={ChevronLeft}
                    aria-label={`${item?.label ?? '该功能'}的上一个功能`}
                    iconSize={14}
                    disabled={pending}
                    onClick={() => cycle(index, -1)}
                  />
                  <IconButton
                    icon={ChevronRight}
                    aria-label={`${item?.label ?? '该功能'}的下一个功能`}
                    iconSize={14}
                    disabled={pending}
                    onClick={() => cycle(index, 1)}
                  />
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section
        className={cx(styles.moreCatalog, editIndex != null && styles.moreCatalogLive)}
        aria-label={editIndex != null ? '可更换布局' : '全部功能'}
      >
        <h3 className={styles.moreTitle}>
          {editIndex != null ? '可更换布局' : '全部功能'}
        </h3>
        <ul className={cx(styles.moreList, editIndex != null && styles.moreListLive)}>
          {IMAGEGEN_WORKFLOWS.map((item) => {
            const Icon = item.icon
            const placed = editIndex != null && draft[editIndex] === item.id
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={cx(styles.moreItem, placed && styles.moreItemOn)}
                  disabled={pending}
                  onClick={() => pick(item.id)}
                >
                  <span className={styles.wfIcon}>
                    <Icon size={16} />
                  </span>
                  <span className={styles.wfMeta}>
                    <span className={styles.wfLabel}>{item.label}</span>
                    <span className={styles.wfHint}>{item.hint}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      {error ? (
        <p className={styles.moreError} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>,
    document.body,
  )
}
