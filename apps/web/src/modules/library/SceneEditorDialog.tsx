import { useId, useState, type FormEvent } from 'react'
import type {
  LibrarySceneDetail,
  LibrarySceneMediaRole,
} from '@vertexidea/shared'
import { Button, Dialog, Field, Input, Trash, Upload, cx } from '@vertexidea/ui'
import {
  createLibraryScene,
  putLibrarySceneMedia,
  updateLibraryScene,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  editing?: LibrarySceneDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (scene: LibrarySceneDetail) => void
}

type MediaDraft = {
  localId: string
  role: LibrarySceneMediaRole
  file: File | null
  previewUrl: string | null
  existingUrl?: string | null
  existingObjectKey?: string | null
  existingId?: string
}

type FormState = {
  name: string
  notes: string
  primary: MediaDraft
  extras: MediaDraft[]
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function mediaLocalId(role: LibrarySceneMediaRole): string {
  return `lsm_${role}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

function emptyMedia(role: LibrarySceneMediaRole): MediaDraft {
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
    notes: '',
    primary: emptyMedia('primary'),
    extras: [],
  }
}

function formFromDetail(detail: LibrarySceneDetail): FormState {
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

export function SceneEditorDialog({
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

  function addExtra(file: File) {
    setForm((prev) => ({
      ...prev,
      extras: [
        ...prev.extras,
        {
          localId: mediaLocalId('other'),
          role: 'other',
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
      setAlertMessage('请填写场景名称')
      return
    }
    if (!form.primary.existingObjectKey && !form.primary.file) {
      setAlertMessage('至少需要一张主图')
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
            name,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      } else {
        scene = await createLibraryScene(
          token,
          {
            name,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      }

      const uploadMedia: Array<{
        id: string
        role: LibrarySceneMediaRole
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
          label: `上传场景「${name}」`,
          files: uploadMedia.map((m) => m.file),
          kind: 'image',
          librarySceneId: scene.id,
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
        scene = await putLibrarySceneMedia(
          token,
          scene.id,
          { media: mediaBody },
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

  const primaryPreview = form.primary.previewUrl || form.primary.existingUrl

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑场景' : '登记场景'}
      description="主图必填；可追加补充图，供生图场景参考"
      size="lg"
    >
      <form id={formId} className={styles.editorForm} onSubmit={onSubmit}>
        <Field label="名称" htmlFor={`${formId}-name`}>
          <Input
            id={`${formId}-name`}
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="如：白墙棚拍 / 街景夜景"
            disabled={busy}
            required
          />
        </Field>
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
            <span>补充图</span>
            <div className={styles.extraAddGroup}>
              <label className={styles.extraAdd}>
                添加
                <input
                  type="file"
                  accept={ACCEPT}
                  hidden
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) addExtra(file)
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
