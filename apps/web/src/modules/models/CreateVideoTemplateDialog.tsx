import { useId, useState } from 'react'
import type { Template } from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Field,
  Input,
  Select,
  Upload,
  cx,
} from '@vertexidea/ui'
import { isUploadImage } from '../../lib/collect-upload-images'
import { createVideoTemplate } from './createVideoTemplate'
import styles from './models.module.css'
import {
  VIDEO_CATEGORY_OPTIONS,
  type VideoCategoryId,
} from './videoCategories'

type Props = {
  open: boolean
  token: string
  /** Prefill category from current wall chip when set. */
  defaultCategory?: string
  onOpenChange: (open: boolean) => void
  onCreated?: (tpl: Template) => void
}

type MediaDraft = {
  file: File
  previewUrl: string
}

const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov'
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function isUploadVideo(file: File): boolean {
  if (file.type.startsWith('video/')) return true
  return /\.(mp4|webm|mov)$/i.test(file.name)
}

function revokeDraft(draft: MediaDraft | null) {
  if (draft) URL.revokeObjectURL(draft.previewUrl)
}

export function CreateVideoTemplateDialog({
  open,
  token,
  defaultCategory,
  onOpenChange,
  onCreated,
}: Props) {
  const formId = useId()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Exclude<VideoCategoryId, ''>>(
    '产品展示',
  )
  const [video, setVideo] = useState<MediaDraft | null>(null)
  const [cover, setCover] = useState<MediaDraft | null>(null)
  const [pending, setPending] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      const pref =
        defaultCategory &&
        VIDEO_CATEGORY_OPTIONS.some((c) => c.id === defaultCategory)
          ? (defaultCategory as Exclude<VideoCategoryId, ''>)
          : '产品展示'
      setTitle('')
      setCategory(pref)
      setVideo((prev) => {
        revokeDraft(prev)
        return null
      })
      setCover((prev) => {
        revokeDraft(prev)
        return null
      })
      setPending(false)
      setProgress(null)
      setError(null)
    } else {
      setVideo((prev) => {
        revokeDraft(prev)
        return null
      })
      setCover((prev) => {
        revokeDraft(prev)
        return null
      })
    }
  }

  function setVideoFile(file: File | null) {
    setVideo((prev) => {
      revokeDraft(prev)
      if (!file) return null
      return { file, previewUrl: URL.createObjectURL(file) }
    })
  }

  function setCoverFile(file: File | null) {
    setCover((prev) => {
      revokeDraft(prev)
      if (!file) return null
      return { file, previewUrl: URL.createObjectURL(file) }
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      setError('请填写标题')
      return
    }
    if (!category) {
      setError('请选择分类')
      return
    }
    if (!video) {
      setError('请上传预览视频')
      return
    }
    if (!token) {
      setError('未登录')
      return
    }

    setPending(true)
    setError(null)
    try {
      const tpl = await createVideoTemplate({
        token,
        title: title.trim(),
        category,
        videoFile: video.file,
        coverFile: cover?.file ?? null,
        onProgress: setProgress,
      })

      revokeDraft(video)
      revokeDraft(cover)
      setVideo(null)
      setCover(null)
      onOpenChange(false)
      onCreated?.(tpl)
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建视频模板失败')
    } finally {
      setPending(false)
      setProgress(null)
    }
  }

  const canSubmit =
    !pending && Boolean(title.trim()) && Boolean(category) && Boolean(video)

  return (
    <Dialog
      open={open}
      title="新建视频模板"
      description="上传预览视频，归入分类后出现在「我的」；未传封面时自动取首帧"
      onClose={() => !pending && onOpenChange(false)}
      size="md"
      footer={
        <>
          <span className={styles.createFootMeta}>
            {progress
              ? progress
              : video
                ? cover
                  ? '已选视频与封面'
                  : '已选预览视频（将自动取首帧作封面）'
                : '请上传预览视频'}
          </span>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            variant="primary"
            leadingIcon={<Upload size={14} />}
            disabled={!canSubmit}
            onClick={() => {
              const formEl = document.getElementById(
                formId,
              ) as HTMLFormElement | null
              formEl?.requestSubmit()
            }}
          >
            {pending ? '创建中…' : '确认创建'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className={styles.createForm}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <Field label="标题" htmlFor="vtpl-title">
          <Input
            id="vtpl-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：白鞋上脚展示"
            autoFocus
            disabled={pending}
          />
        </Field>

        <Field label="分类" htmlFor="vtpl-category">
          <Select
            id="vtpl-category"
            className={styles.createGroupSelect}
            aria-label="视频分类"
            value={category}
            disabled={pending}
            placement="bottom"
            onChange={(e) =>
              setCategory(e.target.value as Exclude<VideoCategoryId, ''>)
            }
          >
            {VIDEO_CATEGORY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>

        <div className={styles.createMediaBlock}>
          <p className={styles.createMediaLabel}>预览视频（必填）</p>
          <MediaDropzone
            accept={VIDEO_ACCEPT}
            kind="video"
            disabled={pending}
            hasFile={Boolean(video)}
            title="拖入预览视频到此处"
            hint="支持 MP4 / WebM，单个文件"
            onPick={(files) => {
              const file = files.find(isUploadVideo)
              if (!file) {
                setError('请选择视频文件')
                return
              }
              setError(null)
              setVideoFile(file)
            }}
          />
          {video ? (
            <div className={styles.createMediaPreview}>
              <video
                src={video.previewUrl}
                className={styles.createMediaVideo}
                muted
                playsInline
                controls
              />
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setVideoFile(null)}
              >
                移除视频
              </Button>
            </div>
          ) : null}
        </div>

        <div className={styles.createMediaBlock}>
          <p className={styles.createMediaLabel}>封面图（可选）</p>
          <MediaDropzone
            accept={IMAGE_ACCEPT}
            kind="image"
            disabled={pending}
            hasFile={Boolean(cover)}
            title="拖入封面图到此处"
            hint="支持 JPG / PNG / WebP；不传则自动取视频首帧作封面"
            onPick={(files) => {
              const file = files.find(isUploadImage)
              if (!file) {
                setError('请选择图片文件')
                return
              }
              setError(null)
              setCoverFile(file)
            }}
          />
          {cover ? (
            <div className={styles.createMediaPreview}>
              <img
                src={cover.previewUrl}
                alt=""
                className={styles.createMediaCover}
              />
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setCoverFile(null)}
              >
                移除封面
              </Button>
            </div>
          ) : null}
        </div>

        {error ? (
          <p className={styles.createError} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

function MediaDropzone({
  accept,
  kind,
  disabled,
  hasFile,
  title,
  hint,
  onPick,
}: {
  accept: string
  kind: 'video' | 'image'
  disabled: boolean
  hasFile: boolean
  title: string
  hint: string
  onPick: (files: File[]) => void
}) {
  const [dragging, setDragging] = useState(false)

  return (
    <div
      className={cx(
        styles.createDrop,
        hasFile && styles.createDropCompact,
        dragging && styles.createDropOn,
        disabled && styles.createDropDisabled,
      )}
      onDragEnter={(e) => {
        if (disabled) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (disabled) return
        e.preventDefault()
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (disabled) return
        e.preventDefault()
        setDragging(false)
        onPick(Array.from(e.dataTransfer.files ?? []))
      }}
    >
      {hasFile ? (
        <p className={styles.createDropHint}>
          {kind === 'video' ? '替换视频' : '替换封面'}，或继续拖入
        </p>
      ) : (
        <>
          <Upload size={22} className={styles.createDropIcon} aria-hidden />
          <p className={styles.createDropTitle}>{title}</p>
          <p className={styles.createDropHint}>{hint}</p>
        </>
      )}
      <label className={styles.createFileBtn}>
        选择文件
        <input
          type="file"
          accept={accept}
          hidden
          disabled={disabled}
          onChange={(e) => {
            onPick(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
      </label>
    </div>
  )
}
