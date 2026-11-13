import { useId, useState, type FormEvent } from 'react'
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
  onCategoriesChanged?: () => void
}

export function SceneEditorDialog({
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
      if (editing) angles.setFromExisting(draftsFromSceneMedia(editing.media))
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
      setAlertMessage('请填写场景名称')
      return
    }
    if (!angles.hasImage) {
      setAlertMessage('至少需要一张参考图')
      return
    }

    setBusy(true)
    setAlertMessage(null)
    try {
      let scene: LibrarySceneDetail
      if (editing) {
        scene = await updateLibraryScene(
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
        scene = await createLibraryScene(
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
        label: `上传场景「${trimmed}」`,
        images: angles.images,
        dirty: angles.dirty || !editing,
        scope: { kind: 'scene', entityId: scene.id },
        runUpload,
      })
      if (!resolved.ok) {
        setAlertMessage(resolved.error)
        setBusy(false)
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

      onSaved?.(scene)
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
      title={editing ? '编辑场景' : '登记场景'}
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
            placeholder="如：白墙棚拍 / 街景夜景"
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
          kind="scene"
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
