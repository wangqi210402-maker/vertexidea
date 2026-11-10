import { useId, useState, type FormEvent } from 'react'
import type {
  LibraryGarmentDetail,
  LibraryGarmentMediaRole,
} from '@vertexidea/shared'
import { Button, Dialog, Field, Input, Trash, Upload, cx } from '@vertexidea/ui'
import {
  createLibraryGarment,
  putLibraryGarmentMedia,
  updateLibraryGarment,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  editing?: LibraryGarmentDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (garment: LibraryGarmentDetail) => void
}

type MediaDraft = {
  localId: string
  role: LibraryGarmentMediaRole
  file: File | null
  previewUrl: string | null
  existingUrl?: string | null
  existingObjectKey?: string | null
  existingId?: string
}

type FormState = {
  name: string
  color: string
  style: string
  hemNote: string
  notes: string
  primary: MediaDraft
  extras: MediaDraft[]
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function mediaLocalId(role: LibraryGarmentMediaRole): string {
  return `lgm_${role}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

function emptyMedia(role: LibraryGarmentMediaRole): MediaDraft {
  return {
    localId: mediaLocalId(role),
    role,
    file: null,
    previewUrl: null,
  }
}

function emptyForm(): FormState {
  return {
    name: '',
    color: '',
    style: '',
    hemNote: '',
    notes: '',
    primary: emptyMedia('primary'),
    extras: [],
  }
}

function formFromDetail(detail: LibraryGarmentDetail): FormState {
  const primary = detail.media.find((m) => m.role === 'primary')
  const extras = detail.media
    .filter((m) => m.role !== 'primary')
    .map((m) => ({
      localId: m.id,
      role: m.role,
      file: null,
      previewUrl: null,
      existingUrl: m.thumbUrl || m.imageUrl,
      existingObjectKey: m.objectKey,
      existingId: m.id,
    }))
  return {
    name: detail.name,
    color: detail.color ?? '',
    style: detail.style ?? '',
    hemNote: detail.hemNote ?? '',
    notes: detail.notes ?? '',
    primary: {
      localId: primary?.id ?? mediaLocalId('primary'),
      role: 'primary',
      file: null,
      previewUrl: null,
      existingUrl: primary?.thumbUrl || primary?.imageUrl,
      existingObjectKey: primary?.objectKey ?? null,
      existingId: primary?.id,
    },
    extras,
  }
}

function revokeForm(form: FormState) {
  if (form.primary.previewUrl) URL.revokeObjectURL(form.primary.previewUrl)
  form.extras.forEach((e) => {
    if (e.previewUrl) URL.revokeObjectURL(e.previewUrl)
  })
}

export function GarmentEditorDialog({
  open,
  token,
  editing = null,
  onOpenChange,
  onSaved,
}: Props) {
  const formId = useId()
  const { runUpload } = useMediaUpload()
  const [form, setForm] = useState<FormState>(() => emptyForm())
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setForm((prev) => {
        revokeForm(prev)
        return editing ? formFromDetail(editing) : emptyForm()
      })
      setBusy(false)
      setAlertMessage(null)
    } else {
      setForm((prev) => {
        revokeForm(prev)
        return emptyForm()
      })
    }
  }

  function setPrimaryFile(file: File | null) {
    setForm((prev) => {
      if (prev.primary.previewUrl) URL.revokeObjectURL(prev.primary.previewUrl)
      return {
        ...prev,
        primary: {
          ...prev.primary,
          file,
          previewUrl: file ? URL.createObjectURL(file) : null,
        },
      }
    })
  }

  function addExtra(role: LibraryGarmentMediaRole, file: File) {
    setForm((prev) => ({
      ...prev,
      extras: [
        ...prev.extras,
        {
          localId: mediaLocalId(role),
          role,
          file,
          previewUrl: URL.createObjectURL(file),
        },
      ],
    }))
  }

  function removeExtra(localId: string) {
    setForm((prev) => {
      const hit = prev.extras.find((e) => e.localId === localId)
      if (hit?.previewUrl) URL.revokeObjectURL(hit.previewUrl)
      return {
        ...prev,
        extras: prev.extras.filter((e) => e.localId !== localId),
      }
    })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setAlertMessage('请填写服装名称')
      return
    }
    if (!form.primary.existingObjectKey && !form.primary.file) {
      setAlertMessage('至少需要一张主图')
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
            name,
            color: form.color.trim() || null,
            style: form.style.trim() || null,
            hemNote: form.hemNote.trim() || null,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      } else {
        garment = await createLibraryGarment(
          token,
          {
            name,
            color: form.color.trim() || null,
            style: form.style.trim() || null,
            hemNote: form.hemNote.trim() || null,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      }

      const uploadMedia: Array<{
        id: string
        role: LibraryGarmentMediaRole
        file: File
        sortOrder: number
      }> = []
      if (form.primary.file) {
        uploadMedia.push({
          id: form.primary.localId,
          role: 'primary',
          file: form.primary.file,
          sortOrder: 0,
        })
      }
      form.extras.forEach((ex, i) => {
        if (ex.file) {
          uploadMedia.push({
            id: ex.localId,
            role: ex.role,
            file: ex.file,
            sortOrder: 10 + i,
          })
        }
      })

      const uploaded = new Map<
        string,
        { objectKey: string; thumbObjectKey: string | null }
      >()
      if (uploadMedia.length > 0) {
        const { failures } = await runUpload({
          token,
          label: `上传服装「${name}」`,
          files: uploadMedia.map((m) => m.file),
          kind: 'image',
          libraryGarmentId: garment.id,
          libraryMediaIds: uploadMedia.map((m) => m.id),
          onUploaded: async (result) => {
            const media = uploadMedia[result.index]
            if (!media) return
            uploaded.set(media.id, {
              objectKey: result.objectKey,
              thumbObjectKey: result.thumbObjectKey,
            })
          },
        })
        if (failures.length > 0) {
          setAlertMessage(failures[0] ?? '上传失败')
          setBusy(false)
          return
        }
      }

      const mediaBody = []
      for (const draft of [form.primary, ...form.extras]) {
        const up = uploaded.get(draft.localId)
        if (up) {
          mediaBody.push({
            id: draft.localId,
            role: draft.role,
            objectKey: up.objectKey,
            thumbObjectKey: up.thumbObjectKey,
            sortOrder: draft.role === 'primary' ? 0 : 10,
          })
        }
      }

      if (mediaBody.length > 0) {
        garment = await putLibraryGarmentMedia(
          token,
          garment.id,
          { media: mediaBody },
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

  const primaryPreview = form.primary.previewUrl || form.primary.existingUrl

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑服装' : '登记服装'}
      description="主图必填；细节/背面可选，裙摆说明供后续生图提示词"
      size="lg"
    >
      <form id={formId} className={styles.editorForm} onSubmit={onSubmit}>
        <div className={styles.editorGrid}>
          <Field label="名称" htmlFor={`${formId}-name`}>
            <Input
              id={`${formId}-name`}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="如：米色针织开衫"
              disabled={busy}
              required
            />
          </Field>
          <Field label="色系" htmlFor={`${formId}-color`}>
            <Input
              id={`${formId}-color`}
              value={form.color}
              onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))}
              disabled={busy}
            />
          </Field>
          <Field label="款式" htmlFor={`${formId}-style`}>
            <Input
              id={`${formId}-style`}
              value={form.style}
              onChange={(e) => setForm((p) => ({ ...p, style: e.target.value }))}
              disabled={busy}
            />
          </Field>
          <Field label="裙摆说明" htmlFor={`${formId}-hem`}>
            <Input
              id={`${formId}-hem`}
              value={form.hemNote}
              onChange={(e) =>
                setForm((p) => ({ ...p, hemNote: e.target.value }))
              }
              placeholder="如：及膝 / 拖地"
              disabled={busy}
            />
          </Field>
        </div>
        <Field label="备注" htmlFor={`${formId}-notes`}>
          <Input
            id={`${formId}-notes`}
            value={form.notes}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            disabled={busy}
          />
        </Field>

        <div className={styles.slotCard}>
          <div className={styles.slotHead}>
            <span>
              主图<em className={styles.req}>*</em>
            </span>
            {form.primary.file || form.primary.existingUrl ? (
              <button
                type="button"
                className={styles.slotClear}
                onClick={() => setPrimaryFile(null)}
                disabled={busy}
              >
                <Trash size={14} />
              </button>
            ) : null}
          </div>
          <label
            className={cx(
              styles.slotDrop,
              primaryPreview && styles.slotDropFilled,
            )}
          >
            {primaryPreview ? (
              <img src={primaryPreview} alt="" className={styles.slotPreview} />
            ) : (
              <span className={styles.slotHint}>
                <Upload size={16} />
                选择主图
              </span>
            )}
            <input
              type="file"
              accept={ACCEPT}
              hidden
              disabled={busy}
              onChange={(e) => {
                setPrimaryFile(e.target.files?.[0] ?? null)
                e.target.value = ''
              }}
            />
          </label>
        </div>

        <div className={styles.extraBlock}>
          <div className={styles.extraHead}>
            <span>细节 / 背面</span>
            <div className={styles.extraAddGroup}>
              <label className={styles.extraAdd}>
                细节
                <input
                  type="file"
                  accept={ACCEPT}
                  hidden
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) addExtra('detail', file)
                    e.target.value = ''
                  }}
                />
              </label>
              <label className={styles.extraAdd}>
                背面
                <input
                  type="file"
                  accept={ACCEPT}
                  hidden
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) addExtra('back', file)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
          </div>
          {form.extras.length > 0 ? (
            <div className={styles.extraGrid}>
              {form.extras.map((ex) => (
                <div key={ex.localId} className={styles.extraTile}>
                  <img
                    src={ex.previewUrl || ex.existingUrl || ''}
                    alt=""
                    className={styles.slotPreview}
                  />
                  <span className={styles.extraRole}>{ex.role}</span>
                  <button
                    type="button"
                    className={styles.slotClear}
                    onClick={() => removeExtra(ex.localId)}
                    disabled={busy}
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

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
