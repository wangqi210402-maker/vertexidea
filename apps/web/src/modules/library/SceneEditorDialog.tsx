import { useId, useRef, useState, type FormEvent } from 'react'
import type { LibrarySceneDetail } from '@vertexidea/shared'
import { Button, Dialog, Field, Input } from '@vertexidea/ui'
import {
  createLibraryScene,
  putLibrarySceneMedia,
  updateLibraryScene,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import {
  MultiAngleImageField,
  createAnglePasteHandler,
  draftsFromSceneMedia,
  mapSceneMedia,
  resolveAngleKeys,
  useAngleImages,
} from './angles'
import { LibraryCategoryField } from './LibraryCategoryField'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  editing?: LibrarySceneDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (scene: LibrarySceneDetail) => void
  onFailed?: (message: string) => void
  onCategoriesChanged?: () => void
}

export function SceneEditorDialog({
  open,
  token,
  editing = null,
  onOpenChange,
  onSaved,
  onFailed,
  onCategoriesChanged,
}: Props) {
  const formId = useId()
  const submitLock = useRef(false)
  const { runUpload } = useMediaUpload()
  const angles = useAngleImages()
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setName(editing?.name ?? '')
      setNotes(editing?.notes ?? '')
      setCategoryId(editing?.categoryId ?? null)
      if (editing) angles.setFromExisting(draftsFromSceneMedia(editing.media))
      else angles.clear()
      submitLock.current = false
      setAlertMessage(null)
    } else {
      angles.clear()
      setName('')
      setNotes('')
      setCategoryId(null)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitLock.current) return
    const trimmed = name.trim()
    if (!trimmed) {
      setAlertMessage('请填写场景名称')
      return
    }
    if (!angles.hasImage) {
      setAlertMessage('至少需要一张参考图')
      return
    }

    const draft = {
      name: trimmed,
      notes: notes.trim() || null,
      categoryId,
      images: angles.images.slice(),
      dirty: angles.dirty || !editing,
      editing,
    }
    setAlertMessage(null)
    submitLock.current = true
    onOpenChange(false)

    let scene: LibrarySceneDetail | null = null
    try {
      if (draft.editing) {
        scene = await updateLibraryScene(
          token,
          draft.editing.id,
          {
            name: draft.name,
            notes: draft.notes,
            categoryId: draft.categoryId,
          },
          crypto.randomUUID(),
        )
      } else {
        scene = await createLibraryScene(
          token,
          {
            name: draft.name,
            notes: draft.notes,
            categoryId: draft.categoryId,
          },
          crypto.randomUUID(),
        )
      }

      const resolved = await resolveAngleKeys({
        token,
        label: `上传场景「${draft.name}」`,
        images: draft.images,
        dirty: draft.dirty,
        scope: { kind: 'scene', entityId: scene.id },
        runUpload,
      })
      if (!resolved.ok) {
        await onSaved?.(scene)
        onFailed?.(resolved.error)
        return
      }
      if (!resolved.skipped) {
        scene = await putLibrarySceneMedia(
          token,
          scene.id,
          { media: mapSceneMedia(resolved.resolved) },
          crypto.randomUUID(),
        )
      }

      await onSaved?.(scene)
    } catch (err) {
      if (scene) await onSaved?.(scene)
      onFailed?.(err instanceof Error ? err.message : '保存失败')
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑场景' : '登记场景'}
      description="上传 1–3 张多角度参考图，填写名称即可"
      size="md"
    >
      <form
        id={formId}
        className={styles.editorForm}
        onSubmit={onSubmit}
        onPaste={createAnglePasteHandler({
          enabled: angles.canAdd,
          onAddFiles: angles.addFiles,
        })}
      >
        <Field label="名称" htmlFor={`${formId}-name`}>
          <Input
            id={`${formId}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：白墙棚拍 / 街景夜景"
            required
          />
        </Field>
        <Field label="备注" htmlFor={`${formId}-notes`}>
          <Input
            id={`${formId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="可选"
          />
        </Field>

        <LibraryCategoryField
          token={token}
          kind="scene"
          formId={formId}
          value={categoryId}
          onChange={setCategoryId}
          onCategoriesChanged={onCategoriesChanged}
        />

        <MultiAngleImageField
          images={angles.images}
          canAdd={angles.canAdd}
          max={angles.max}
          onAddFiles={angles.addFiles}
          onReplaceAt={angles.replaceAt}
          onRemoveAt={angles.removeAt}
        />

        {alertMessage ? <p className={styles.flash}>{alertMessage}</p> : null}

        <div className={styles.editorActions}>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button type="submit">{editing ? '保存' : '登记'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
