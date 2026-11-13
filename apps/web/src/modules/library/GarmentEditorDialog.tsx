import { useId, useState, type FormEvent } from 'react'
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
  onCategoriesChanged?: () => void
}

export function GarmentEditorDialog({
  open,
  token,
  editing = null,
  onOpenChange,
  onSaved,
  onCategoriesChanged,
}: Props) {
  const formId = useId()
  const { runUpload } = useMediaUpload()
  const angles = useAngleImages()
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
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
      setBusy(false)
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
    const trimmed = name.trim()
    if (!trimmed) {
      setAlertMessage('请填写服装名称')
      return
    }
    if (!angles.hasImage) {
      setAlertMessage('至少需要一张参考图')
      return
    }

    setBusy(true)
    setAlertMessage(null)
    try {
      let garment: LibraryGarmentDetail
      if (editing) {
        garment = await updateLibraryGarment(
          token,
          editing.id,
          {
            name: trimmed,
            notes: notes.trim() || null,
            categoryId,
          },
          crypto.randomUUID(),
        )
      } else {
        garment = await createLibraryGarment(
          token,
          {
            name: trimmed,
            notes: notes.trim() || null,
            categoryId,
          },
          crypto.randomUUID(),
        )
      }

      const resolved = await resolveAngleKeys({
        token,
        label: `上传服装「${trimmed}」`,
        images: angles.images,
        dirty: angles.dirty || !editing,
        scope: { kind: 'garment', entityId: garment.id },
        runUpload,
      })
      if (!resolved.ok) {
        setAlertMessage(resolved.error)
        setBusy(false)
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

      onSaved?.(garment)
      onOpenChange(false)
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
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
          enabled: !busy && angles.canAdd,
          onAddFiles: angles.addFiles,
        })}
      >
        <Field label="名称" htmlFor={`${formId}-name`}>
          <Input
            id={`${formId}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：米色针织开衫"
            disabled={busy}
            required
          />
        </Field>
        <Field label="备注" htmlFor={`${formId}-notes`}>
          <Input
            id={`${formId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="可选"
            disabled={busy}
          />
        </Field>

        <LibraryCategoryField
          token={token}
          kind="garment"
          formId={formId}
          value={categoryId}
          disabled={busy}
          onChange={setCategoryId}
          onCategoriesChanged={onCategoriesChanged}
        />

        <MultiAngleImageField
          images={angles.images}
          canAdd={angles.canAdd}
          max={angles.max}
          disabled={busy}
          onAddFiles={angles.addFiles}
          onReplaceAt={angles.replaceAt}
          onRemoveAt={angles.removeAt}
        />

        {alertMessage ? <p className={styles.flash}>{alertMessage}</p> : null}

        <div className={styles.editorActions}>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? '保存中…' : editing ? '保存' : '登记'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
