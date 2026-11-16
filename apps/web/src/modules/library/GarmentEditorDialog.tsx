import { useId, useRef, useState, type FormEvent } from 'react'
import type { LibraryGarmentDetail } from '@vertexidea/shared'
import { Button, Dialog, Field, Input } from '@vertexidea/ui'
import {
  createLibraryGarment,
  putLibraryGarmentMedia,
  updateLibraryGarment,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import {
  MultiAngleImageField,
  createAnglePasteHandler,
  draftsFromGarmentMedia,
  mapGarmentMedia,
  resolveAngleKeys,
  useAngleImages,
} from './angles'
import { LibraryCategoryField } from './LibraryCategoryField'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  editing?: LibraryGarmentDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (garment: LibraryGarmentDetail) => void
  onFailed?: (message: string) => void
  onCategoriesChanged?: () => void
}

export function GarmentEditorDialog({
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
      if (editing) angles.setFromExisting(draftsFromGarmentMedia(editing.media))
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
      setAlertMessage('请填写服装名称')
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

    let garment: LibraryGarmentDetail | null = null
    try {
      if (draft.editing) {
        garment = await updateLibraryGarment(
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
        garment = await createLibraryGarment(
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
        label: `上传服装「${draft.name}」`,
        images: draft.images,
        dirty: draft.dirty,
        scope: { kind: 'garment', entityId: garment.id },
        runUpload,
      })
      if (!resolved.ok) {
        await onSaved?.(garment)
        onFailed?.(resolved.error)
        return
      }
      if (!resolved.skipped) {
        garment = await putLibraryGarmentMedia(
          token,
          garment.id,
          { media: mapGarmentMedia(resolved.resolved) },
          crypto.randomUUID(),
        )
      }

      await onSaved?.(garment)
    } catch (err) {
      if (garment) await onSaved?.(garment)
      onFailed?.(err instanceof Error ? err.message : '保存失败')
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑服装' : '登记服装'}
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
            placeholder="如：米色针织开衫"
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
          kind="garment"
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
