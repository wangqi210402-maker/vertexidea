import { useId, useState, type FormEvent, type ReactNode } from 'react'
import type { LibraryModelDetail } from '@vertexidea/shared'
import { Button, Dialog, Field, Input, Trash, cx } from '@vertexidea/ui'
import {
  createLibraryModel,
  putLibraryModelSlots,
  updateLibraryModel,
} from '../../api/library'
import { useMediaUpload } from '../../shell/media-transfer'
import {
  MAX_MODEL_ANGLE_IMAGES,
  createAnglePasteHandler,
  draftsFromModelSlots,
  mapModelSlots,
  resolveAngleKeys,
  useAngleImages,
} from './angles'
import { LibraryCategoryField } from './LibraryCategoryField'
import { ModelGeneratePanel } from './ModelGeneratePanel'
import { ModelPortraitStage } from './ModelPortraitStage'
import styles from './library.module.css'

type EditorTab = 'upload' | 'generate'

type Props = {
  open: boolean
  token: string
  editing?: LibraryModelDetail | null
  onOpenChange: (open: boolean) => void
  onSaved?: (model: LibraryModelDetail) => void | Promise<void>
  onFailed?: (message: string) => void
  onDelete?: () => void
  onCategoriesChanged?: () => void
}

export function ModelEditorDialog({
  open,
  token,
  editing = null,
  onOpenChange,
  onSaved,
  onFailed,
  onDelete,
  onCategoriesChanged,
}: Props) {
  const formId = useId()
  const { runUpload } = useMediaUpload()
  const angles = useAngleImages({ max: MAX_MODEL_ANGLE_IMAGES })
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [tab, setTab] = useState<EditorTab>('upload')
  const [generateFooter, setGenerateFooter] = useState<ReactNode>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  const isCreate = !editing

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setName(editing?.name ?? '')
      setNotes(editing?.notes ?? '')
      setCategoryId(editing?.categoryId ?? null)
      if (editing) angles.setFromExisting(draftsFromModelSlots(editing.slots))
      else angles.clear()
      setBusy(false)
      setAlertMessage(null)
      setTab('upload')
      setGenerateFooter(null)
    } else {
      angles.clear()
      setName('')
      setNotes('')
      setCategoryId(null)
      setTab('upload')
      setGenerateFooter(null)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setAlertMessage('请填写模特名称')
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
    onOpenChange(false)

    let model: LibraryModelDetail | null = null
    try {
      if (draft.editing) {
        model = await updateLibraryModel(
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
        model = await createLibraryModel(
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
        label: `上传模特「${draft.name}」`,
        images: draft.images,
        dirty: draft.dirty,
        scope: { kind: 'model', entityId: model.id },
        runUpload,
      })
      if (!resolved.ok) {
        await onSaved?.(model)
        onFailed?.(resolved.error)
        return
      }
      if (!resolved.skipped) {
        model = await putLibraryModelSlots(
          token,
          model.id,
          { slots: mapModelSlots(resolved.resolved) },
          crypto.randomUUID(),
        )
      }

      await onSaved?.(model)
    } catch (err) {
      if (model) await onSaved?.(model)
      onFailed?.(err instanceof Error ? err.message : '保存失败')
    }
  }

  const showGenerate = isCreate && tab === 'generate'
  const description = editing
    ? '上传参考图并填写名称，即可登记到模特库'
    : showGenerate
      ? '描述可选、以描述为主；参数作补充，DeepSeek 写提示词后出图，再勾选身份与全身入库'
      : '上传一张清晰参考图，填写名称与分类即可登记'

  const dialogFooter = showGenerate
    ? generateFooter
    : (
        <>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          {editing?.deletable && onDelete ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={onDelete}
            >
              <Trash size={16} />
              删除
            </Button>
          ) : null}
          <Button type="submit" form={formId} disabled={busy}>
            {busy ? '保存中…' : editing ? '保存' : '创建'}
          </Button>
        </>
      )

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={editing ? '编辑模特' : '新建模特'}
      description={description}
      size="lg"
      className={styles.modelEditorDialog}
      footer={dialogFooter}
    >
      {isCreate ? (
        <div className={styles.dialogTabs} role="tablist" aria-label="登记方式">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'upload'}
            className={cx(styles.dialogTab, tab === 'upload' && styles.dialogTabOn)}
            disabled={busy}
            onClick={() => setTab('upload')}
          >
            上传登记
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'generate'}
            className={cx(
              styles.dialogTab,
              tab === 'generate' && styles.dialogTabOn,
            )}
            disabled={busy}
            onClick={() => setTab('generate')}
          >
            模特生成
          </button>
        </div>
      ) : null}

      {isCreate ? (
        <div
          className={tab === 'generate' ? undefined : styles.tabPanelHidden}
          hidden={tab !== 'generate'}
        >
          <ModelGeneratePanel
            token={token}
            open={open}
            name={name}
            categoryId={categoryId}
            onNameChange={setName}
            onCategoryChange={setCategoryId}
            onCategoriesChanged={onCategoriesChanged}
            onSaved={(model) => {
              onSaved?.(model)
              onOpenChange(false)
            }}
            onCancel={() => onOpenChange(false)}
            onFooterChange={setGenerateFooter}
          />
        </div>
      ) : null}

      {!showGenerate ? (
        <form
          id={formId}
          className={cx(
            styles.uploadLayout,
            isCreate && styles.editorFormAfterTabs,
          )}
          onSubmit={onSubmit}
          onPaste={createAnglePasteHandler({
            enabled: !busy,
            onAddFiles: (files) => {
              if (angles.images.length > 0) {
                angles.replaceAt(0, files[0] ?? null)
              } else {
                angles.addFiles(files)
              }
            },
          })}
        >
          <ModelPortraitStage
            image={angles.images[0] ?? null}
            disabled={busy}
            onAddFiles={angles.addFiles}
            onReplace={(file) => {
              if (file) angles.replaceAt(0, file)
              else angles.clear()
            }}
            onClear={() => angles.clear()}
          />

          <div className={styles.uploadMeta}>
            <div className={styles.uploadMetaMain}>
              <p className={styles.uploadSectionLabel}>基本信息</p>
              <Field label="名称" htmlFor={`${formId}-name`}>
                <Input
                  id={`${formId}-name`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：模特 A"
                  disabled={busy}
                  required
                />
              </Field>
              <Field label="备注" htmlFor={`${formId}-notes`}>
                <Input
                  id={`${formId}-notes`}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="可选，如风格、适用场景"
                  disabled={busy}
                />
              </Field>
              <LibraryCategoryField
                token={token}
                kind="model"
                formId={formId}
                value={categoryId}
                disabled={busy}
                onChange={setCategoryId}
                onCategoriesChanged={onCategoriesChanged}
              />
            </div>

            <aside className={styles.uploadTips} aria-label="参考图建议">
              <p className={styles.uploadTipsTitle}>参考图建议</p>
              <ul className={styles.uploadTipsList}>
                <li>优先清晰正脸或半身，五官可辨</li>
                <li>光线均匀，避免强阴影与过度美颜</li>
                <li>单人出镜；纯色或简洁背景更稳</li>
              </ul>
            </aside>

            {alertMessage ? (
              <p className={styles.flash} role="alert">
                {alertMessage}
              </p>
            ) : null}
          </div>
        </form>
      ) : null}
    </Dialog>
  )
}
