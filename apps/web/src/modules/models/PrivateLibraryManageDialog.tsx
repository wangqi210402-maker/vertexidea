import { useMemo, useState } from 'react'
import type { ImageSetGroup } from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Input,
  ModalConfirm,
  Trash,
  cx,
} from '@vertexidea/ui'
import {
  createImageSetGroup,
  deleteImageSet,
  deleteImageSetGroup,
  updateImageSetGroup,
} from '../../api/resources'
import type { CatalogSetCard, PrivateFolderCard } from './useModelsCatalog'
import styles from './models.module.css'

export type LibraryManageTab = 'categories' | 'sets'

type Props = {
  open: boolean
  token: string
  initialTab?: LibraryManageTab
  folders: PrivateFolderCard[]
  groups: ImageSetGroup[]
  sets: CatalogSetCard[]
  onOpenChange: (open: boolean) => void
  onChanged?: () => void
  onOpenSet?: (setId: string) => void
  onCreateSet?: () => void
}

type PendingCatDelete = {
  id: string
  name: string
  setCount: number
}

type PendingSetDelete = {
  id: string
  name: string
}

/**
 * Private library settings: categories vs image sets.
 * System product-set catalog is never listed here.
 */
export function PrivateLibraryManageDialog({
  open,
  token,
  initialTab = 'categories',
  folders,
  groups,
  sets,
  onOpenChange,
  onChanged,
  onOpenSet,
  onCreateSet,
}: Props) {
  const [tab, setTab] = useState<LibraryManageTab>(initialTab)
  const [seenOpen, setSeenOpen] = useState(open)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [newCatName, setNewCatName] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [pendingCat, setPendingCat] = useState<PendingCatDelete | null>(null)
  const [pendingSet, setPendingSet] = useState<PendingSetDelete | null>(null)
  const [setFilterGroupId, setSetFilterGroupId] = useState('')

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setTab(initialTab)
      setError(null)
      setBusy(false)
      setNewCatName('')
      setRenamingId(null)
      setRenameDraft('')
      setPendingCat(null)
      setPendingSet(null)
      setSetFilterGroupId('')
    }
  }

  const privateSets = useMemo(
    () => sets.filter((s) => s.source === 'private'),
    [sets],
  )

  const filteredSets = useMemo(() => {
    if (!setFilterGroupId) return privateSets
    return privateSets.filter((s) => s.groupId === setFilterGroupId)
  }, [privateSets, setFilterGroupId])

  const catBlocked = pendingCat != null && pendingCat.setCount > 0

  async function handleCreateCategory() {
    const name = newCatName.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      await createImageSetGroup(token, { name }, crypto.randomUUID())
      setNewCatName('')
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleRenameCategory(id: string) {
    const name = renameDraft.trim()
    if (!name || !token) return
    setBusy(true)
    setError(null)
    try {
      await updateImageSetGroup(token, id, { name }, crypto.randomUUID())
      setRenamingId(null)
      setRenameDraft('')
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '重命名失败')
    } finally {
      setBusy(false)
    }
  }

  async function confirmCatDelete() {
    if (!pendingCat) return
    if (catBlocked) {
      setPendingCat(null)
      return
    }
    if (!token) {
      setError('未登录')
      setPendingCat(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await deleteImageSetGroup(token, pendingCat.id, crypto.randomUUID())
      setPendingCat(null)
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除分类失败')
      setPendingCat(null)
    } finally {
      setBusy(false)
    }
  }

  async function confirmSetDelete() {
    if (!pendingSet || !token) {
      setPendingSet(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await deleteImageSet(token, pendingSet.id, crypto.randomUUID())
      setPendingSet(null)
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除套图失败')
      setPendingSet(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        title="库管理"
        description="管理自己新建的私有分类与套图；系统目录不可删除"
        onClose={() =>
          !busy && !pendingCat && !pendingSet && onOpenChange(false)
        }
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
        <div className={styles.libraryTabs} role="tablist" aria-label="库管理">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'categories'}
            className={cx(
              styles.libraryTab,
              tab === 'categories' && styles.libraryTabOn,
            )}
            onClick={() => setTab('categories')}
          >
            分类设定
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sets'}
            className={cx(
              styles.libraryTab,
              tab === 'sets' && styles.libraryTabOn,
            )}
            onClick={() => setTab('sets')}
          >
            套图设定
          </button>
        </div>

        {tab === 'categories' ? (
          <div className={styles.libraryPane}>
            <div className={styles.libraryAddRow}>
              <Input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="新分类名称"
                aria-label="新分类名称"
                disabled={busy}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleCreateCategory()
                  }
                }}
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={busy || !newCatName.trim()}
                onClick={() => void handleCreateCategory()}
              >
                新建
              </Button>
            </div>

            {folders.length === 0 ? (
              <p className={styles.createHint}>还没有私有分类</p>
            ) : (
              <ul className={styles.manageGroupList}>
                {folders.map((folder) => (
                  <li key={folder.id} className={styles.manageGroupRow}>
                    {renamingId === folder.id ? (
                      <div className={styles.libraryRenameRow}>
                        <Input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          aria-label="分类名称"
                          disabled={busy}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void handleRenameCategory(folder.id)
                            }
                            if (e.key === 'Escape') {
                              setRenamingId(null)
                              setRenameDraft('')
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busy || !renameDraft.trim()}
                          onClick={() => void handleRenameCategory(folder.id)}
                        >
                          保存
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setRenamingId(null)
                            setRenameDraft('')
                          }}
                        >
                          取消
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className={styles.manageGroupInfo}>
                          <span className={styles.manageGroupName}>
                            {folder.name}
                          </span>
                          <span className={styles.manageGroupMeta}>
                            {folder.setCount} 套图
                          </span>
                        </div>
                        <div className={styles.libraryRowActions}>
                          <button
                            type="button"
                            className={styles.createManageBtn}
                            disabled={busy}
                            onClick={() => {
                              setRenamingId(folder.id)
                              setRenameDraft(folder.name)
                            }}
                          >
                            重命名
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            aria-label={`删除分类 ${folder.name}`}
                            onClick={() =>
                              setPendingCat({
                                id: folder.id,
                                name: folder.name,
                                setCount: folder.setCount,
                              })
                            }
                          >
                            <Trash size={14} />
                          </Button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className={styles.libraryPane}>
            <div className={styles.libraryAddRow}>
              <select
                className={styles.libraryFilter}
                aria-label="按分类筛选套图"
                value={setFilterGroupId}
                disabled={busy}
                onChange={(e) => setSetFilterGroupId(e.target.value)}
              >
                <option value="">全部分类</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              {onCreateSet ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    onOpenChange(false)
                    onCreateSet()
                  }}
                >
                  上传套图
                </Button>
              ) : null}
            </div>

            {filteredSets.length === 0 ? (
              <p className={styles.createHint}>该筛选下暂无套图</p>
            ) : (
              <ul className={styles.manageGroupList}>
                {filteredSets.map((set) => (
                  <li key={set.id} className={styles.manageGroupRow}>
                    <div className={styles.manageGroupInfo}>
                      <span className={styles.manageGroupName}>{set.name}</span>
                      <span className={styles.manageGroupMeta}>
                        {set.group} · {set.count} 张
                      </span>
                    </div>
                    <div className={styles.libraryRowActions}>
                      {onOpenSet ? (
                        <button
                          type="button"
                          className={styles.createManageBtn}
                          disabled={busy}
                          onClick={() => {
                            onOpenChange(false)
                            onOpenSet(set.id)
                          }}
                        >
                          打开
                        </button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        aria-label={`删除套图 ${set.name}`}
                        onClick={() =>
                          setPendingSet({ id: set.id, name: set.name })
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
        )}

        {error ? (
          <p className={styles.createError} role="alert">
            {error}
          </p>
        ) : null}
      </Dialog>

      <ModalConfirm
        open={Boolean(pendingCat)}
        title={catBlocked ? '无法删除分类' : '删除分类'}
        description={
          catBlocked && pendingCat
            ? `分类「${pendingCat.name}」下还有 ${pendingCat.setCount} 套图，请先到「套图设定」删除套图后再删分类。`
            : pendingCat
              ? `确认删除分类「${pendingCat.name}」？此操作不可恢复。`
              : undefined
        }
        confirmLabel={catBlocked ? '知道了' : '删除'}
        cancelLabel={catBlocked ? undefined : '取消'}
        danger={!catBlocked}
        busy={busy}
        onConfirm={() => void confirmCatDelete()}
        onCancel={() => !busy && setPendingCat(null)}
      />

      <ModalConfirm
        open={Boolean(pendingSet)}
        title="删除套图"
        description={
          pendingSet
            ? `确认删除套图「${pendingSet.name}」？此操作不可恢复。`
            : undefined
        }
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        busy={busy}
        onConfirm={() => void confirmSetDelete()}
        onCancel={() => !busy && setPendingSet(null)}
      />
    </>
  )
}

/** @deprecated Prefer PrivateLibraryManageDialog */
export { PrivateLibraryManageDialog as ManageImageSetGroupsDialog }
