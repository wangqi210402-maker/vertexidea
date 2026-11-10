import { useId, useState, type FormEvent } from 'react'
import type {
  LibraryModelDetail,
  LibraryModelSlotRole,
} from '@vertexidea/shared'
import { Button, Dialog, Field, Input, Trash, Upload, cx } from '@vertexidea/ui'
import {
  createLibraryModel,
  putLibraryModelSlots,
  updateLibraryModel,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import styles from './library.module.css'

type Props = {
  open: boolean
  token: string
  editing?: LibraryModelDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (model: LibraryModelDetail) => void
}

type SlotDraft = {
  localId: string
  role: LibraryModelSlotRole
  file: File | null
  previewUrl: string | null
  existingUrl?: string | null
  existingObjectKey?: string | null
  existingThumbKey?: string | null
  existingId?: string
}

type FormState = {
  name: string
  code: string
  hair: string
  vibe: string
  suitable: string
  notes: string
  identity: SlotDraft
  fullbody: SlotDraft
  extras: SlotDraft[]
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function slotLocalId(role: LibraryModelSlotRole): string {
  return `lbs_${role}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

function emptySlot(role: LibraryModelSlotRole): SlotDraft {
  return {
    localId: slotLocalId(role),
    role,
    file: null,
    previewUrl: null,
  }
}

function emptyForm(): FormState {
  return {
    name: '',
    code: '',
    hair: '',
    vibe: '',
    suitable: '',
    notes: '',
    identity: emptySlot('identity'),
    fullbody: emptySlot('fullbody'),
    extras: [],
  }
}

function formFromDetail(detail: LibraryModelDetail): FormState {
  const identity = detail.slots.find((s) => s.role === 'identity')
  const fullbody = detail.slots.find((s) => s.role === 'fullbody')
  const extras = detail.slots
    .filter((s) => s.role === 'extra')
    .map((s) => ({
      localId: s.id,
      role: 'extra' as const,
      file: null,
      previewUrl: null,
      existingUrl: s.thumbUrl || s.imageUrl,
      existingObjectKey: s.objectKey,
      existingId: s.id,
    }))
  return {
    name: detail.name,
    code: detail.code ?? '',
    hair: detail.hair ?? '',
    vibe: detail.vibe ?? '',
    suitable: detail.suitable ?? '',
    notes: detail.notes ?? '',
    identity: {
      localId: identity?.id ?? slotLocalId('identity'),
      role: 'identity',
      file: null,
      previewUrl: null,
      existingUrl: identity?.thumbUrl || identity?.imageUrl,
      existingObjectKey: identity?.objectKey ?? null,
      existingId: identity?.id,
    },
    fullbody: {
      localId: fullbody?.id ?? slotLocalId('fullbody'),
      role: 'fullbody',
      file: null,
      previewUrl: null,
      existingUrl: fullbody?.thumbUrl || fullbody?.imageUrl,
      existingObjectKey: fullbody?.objectKey ?? null,
      existingId: fullbody?.id,
    },
    extras,
  }
}

function revokeForm(form: FormState) {
  if (form.identity.previewUrl) URL.revokeObjectURL(form.identity.previewUrl)
  if (form.fullbody.previewUrl) URL.revokeObjectURL(form.fullbody.previewUrl)
  form.extras.forEach((e) => {
    if (e.previewUrl) URL.revokeObjectURL(e.previewUrl)
  })
}

export function ModelEditorDialog({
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

  function setSlotFile(
    key: 'identity' | 'fullbody',
    file: File | null,
  ) {
    setForm((prev) => {
      const cur = prev[key]
      if (cur.previewUrl) URL.revokeObjectURL(cur.previewUrl)
      return {
        ...prev,
        [key]: {
          ...cur,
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
          localId: slotLocalId('extra'),
          role: 'extra',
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
      setAlertMessage('请填写模特名称')
      return
    }
    const needIdentity = !form.identity.existingObjectKey && !form.identity.file
    const needFullbody = !form.fullbody.existingObjectKey && !form.fullbody.file
    if (needIdentity || needFullbody) {
      setAlertMessage('身份图与全身图为必填')
      return
    }

    setBusy(true)
    setAlertMessage(null)
    try {
      let model: LibraryModelDetail
      if (editing) {
        model = await updateLibraryModel(
          token,
          editing.id,
          {
            name,
            code: form.code.trim() || null,
            hair: form.hair.trim() || null,
            vibe: form.vibe.trim() || null,
            suitable: form.suitable.trim() || null,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      } else {
        model = await createLibraryModel(
          token,
          {
            name,
            code: form.code.trim() || null,
            hair: form.hair.trim() || null,
            vibe: form.vibe.trim() || null,
            suitable: form.suitable.trim() || null,
            notes: form.notes.trim() || null,
          },
          crypto.randomUUID(),
        )
      }

      const uploadSlots: Array<{
        id: string
        role: LibraryModelSlotRole
        file: File
        sortOrder: number
      }> = []
      if (form.identity.file) {
        uploadSlots.push({
          id: form.identity.localId,
          role: 'identity',
          file: form.identity.file,
          sortOrder: 0,
        })
      }
      if (form.fullbody.file) {
        uploadSlots.push({
          id: form.fullbody.localId,
          role: 'fullbody',
          file: form.fullbody.file,
          sortOrder: 1,
        })
      }
      form.extras.forEach((ex, i) => {
        if (ex.file) {
          uploadSlots.push({
            id: ex.localId,
            role: 'extra',
            file: ex.file,
            sortOrder: 10 + i,
          })
        }
      })

      const uploaded = new Map<
        string,
        { objectKey: string; thumbObjectKey: string | null }
      >()
      if (uploadSlots.length > 0) {
        const { failures } = await runUpload({
          token,
          label: `上传模特「${name}」`,
          files: uploadSlots.map((s) => s.file),
          kind: 'image',
          libraryModelId: model.id,
          librarySlotIds: uploadSlots.map((s) => s.id),
          onUploaded: async (result) => {
            const slot = uploadSlots[result.index]
            if (!slot) return
            uploaded.set(slot.id, {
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

      const slotsBody = []
      for (const draft of [form.identity, form.fullbody, ...form.extras]) {
        const up = uploaded.get(draft.localId)
        if (up) {
          slotsBody.push({
            id: draft.localId,
            role: draft.role,
            objectKey: up.objectKey,
            thumbObjectKey: up.thumbObjectKey,
            sortOrder:
              draft.role === 'identity'
                ? 0
                : draft.role === 'fullbody'
                  ? 1
                  : 10,
          })
        } else if (draft.existingObjectKey && draft.existingId) {
          // keep existing — no re-register needed unless new uploads
        }
      }

      if (slotsBody.length > 0) {
        model = await putLibraryModelSlots(
          token,
          model.id,
          { slots: slotsBody },
          crypto.randomUUID(),
        )
      }

      onSaved?.(model)
      onOpenChange(false)
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  function renderSlot(
    label: string,
    draft: SlotDraft,
    onPick: (file: File | null) => void,
    required?: boolean,
  ) {
    const preview = draft.previewUrl || draft.existingUrl
    return (
      <div className={styles.slotCard}>
        <div className={styles.slotHead}>
          <span>
            {label}
            {required ? <em className={styles.req}>*</em> : null}
          </span>
          {draft.file || draft.existingUrl ? (
            <button
              type="button"
              className={styles.slotClear}
              onClick={() => onPick(null)}
              disabled={busy}
            >
              <Trash size={14} />
            </button>
          ) : null}
        </div>
        <label className={cx(styles.slotDrop, preview && styles.slotDropFilled)}>
          {preview ? (
            <img src={preview} alt="" className={styles.slotPreview} />
          ) : (
            <span className={styles.slotHint}>
              <Upload size={16} />
              选择图片
            </span>
          )}
          <input
            type="file"
            accept={ACCEPT}
            hidden
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null
              onPick(file)
              e.target.value = ''
            }}
          />
        </label>
      </div>
    )
  }

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑模特' : '新建模特'}
      description="成套需身份图 + 全身图，供生图引用"
      size="lg"
    >
      <form id={formId} className={styles.editorForm} onSubmit={onSubmit}>
        <div className={styles.editorGrid}>
          <Field label="名称" htmlFor={`${formId}-name`}>
            <Input
              id={`${formId}-name`}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="如：模特 A"
              disabled={busy}
              required
            />
          </Field>
          <Field label="编号" htmlFor={`${formId}-code`}>
            <Input
              id={`${formId}-code`}
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
              placeholder="可选，如 M1"
              disabled={busy}
            />
          </Field>
          <Field label="发型" htmlFor={`${formId}-hair`}>
            <Input
              id={`${formId}-hair`}
              value={form.hair}
              onChange={(e) => setForm((p) => ({ ...p, hair: e.target.value }))}
              disabled={busy}
            />
          </Field>
          <Field label="气质" htmlFor={`${formId}-vibe`}>
            <Input
              id={`${formId}-vibe`}
              value={form.vibe}
              onChange={(e) => setForm((p) => ({ ...p, vibe: e.target.value }))}
              disabled={busy}
            />
          </Field>
        </div>
        <Field label="适用场景" htmlFor={`${formId}-suitable`}>
          <Input
            id={`${formId}-suitable`}
            value={form.suitable}
            onChange={(e) =>
              setForm((p) => ({ ...p, suitable: e.target.value }))
            }
            disabled={busy}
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

        <div className={styles.slotRow}>
          {renderSlot('身份图', form.identity, (f) => setSlotFile('identity', f), true)}
          {renderSlot('全身图', form.fullbody, (f) => setSlotFile('fullbody', f), true)}
        </div>

        <div className={styles.extraBlock}>
          <div className={styles.extraHead}>
            <span>补充图</span>
            <label className={styles.extraAdd}>
              <Upload size={14} />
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
          {form.extras.length > 0 ? (
            <div className={styles.extraGrid}>
              {form.extras.map((ex) => (
                <div key={ex.localId} className={styles.extraTile}>
                  <img
                    src={ex.previewUrl || ex.existingUrl || ''}
                    alt=""
                    className={styles.slotPreview}
                  />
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
            {busy ? '保存中…' : editing ? '保存' : '创建'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
