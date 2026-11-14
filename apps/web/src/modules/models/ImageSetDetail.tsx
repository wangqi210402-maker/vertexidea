import { useEffect, useState } from 'react'
import {
  displayFullUrl,
  displayThumbUrl,
  type ImageSetDetail as ImageSetDetailDto,
  type ImageSetScene,
} from '@vertexidea/shared'
import {
  Button,
  ChevronDown,
  ChevronUp,
  Eye,
  Field,
  IconButton,
  Input,
  Trash,
} from '@vertexidea/ui'
import {
  deleteImageSet,
  deleteImageSetScene,
  fetchImageSet,
  registerImageSetScenes,
  updateImageSet,
  updateImageSetScene,
} from '../../api/resources'
import {
  filesFromList,
  isUploadImage,
} from '../../lib/collect-upload-images'
import { resolveSignedMediaUrl } from '../../lib/signed-url-cache'
import { useApiGuard } from '../../hooks/useApiGuard'
import { useMediaUpload } from '../../shell/media-transfer'
import { ImageLightbox } from '../../components/ImageLightbox'
import imagegenStyles from '../imagegen/imagegen.module.css'
import styles from './models.module.css'

type Props = {
  setId: string
  onBack: () => void
  onChanged?: () => void
  onDeleted?: () => void
}

function sceneId(): string {
  return `isc_${crypto.randomUUID().replace(/-/g, '')}`
}

export function ImageSetDetail({
  setId,
  onBack,
  onChanged,
  onDeleted,
}: Props) {
  const { requireToken, onError } = useApiGuard()
  const { runUpload } = useMediaUpload()
  const [detail, setDetail] = useState<ImageSetDetailDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null)
  const [sceneDraft, setSceneDraft] = useState('')

  const reload = async () => {
    const token = requireToken()
    const data = await fetchImageSet(token, setId)
    setDetail(data)
    setName(data.name)
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        await reload()
      } catch (err) {
        if (!cancelled) setError(onError(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [setId, requireToken, onError])

  async function saveMeta() {
    if (!detail) return
    const nextName = name.trim() || detail.name
    if (nextName === detail.name) return
    setBusy(true)
    try {
      const token = requireToken()
      const next = await updateImageSet(
        token,
        detail.id,
        { name: nextName },
        crypto.randomUUID(),
      )
      setDetail(next)
      onChanged?.()
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function renameScene(sc: ImageSetScene, nextName: string) {
    if (!detail) return
    const trimmed = nextName.trim()
    if (!trimmed || trimmed === sc.name) {
      setEditingSceneId(null)
      return
    }
    setBusy(true)
    try {
      const token = requireToken()
      const next = await updateImageSetScene(
        token,
        detail.id,
        sc.id,
        { name: trimmed },
        crypto.randomUUID(),
      )
      setDetail(next)
      setEditingSceneId(null)
      onChanged?.()
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function moveScene(sc: ImageSetScene, dir: -1 | 1) {
    if (!detail) return
    const ordered = [...detail.scenes].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    )
    const idx = ordered.findIndex((x) => x.id === sc.id)
    const swap = ordered[idx + dir]
    if (!swap) return
    setBusy(true)
    try {
      const token = requireToken()
      await updateImageSetScene(
        token,
        detail.id,
        sc.id,
        { sortOrder: swap.sortOrder },
        crypto.randomUUID(),
      )
      const next = await updateImageSetScene(
        token,
        detail.id,
        swap.id,
        { sortOrder: sc.sortOrder },
        crypto.randomUUID(),
      )
      setDetail(next)
      onChanged?.()
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeScene(sc: ImageSetScene) {
    if (!detail) return
    if (!window.confirm(`删除场景「${sc.name}」？`)) return
    setBusy(true)
    try {
      const token = requireToken()
      const next = await deleteImageSetScene(
        token,
        detail.id,
        sc.id,
        crypto.randomUUID(),
      )
      setDetail(next)
      onChanged?.()
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function addFiles(files: File[]) {
    if (!detail) return
    const images = files.filter(isUploadImage)
    if (!images.length) return
    setBusy(true)
    try {
      const token = requireToken()
      const base = detail.scenes.reduce(
        (m, s) => Math.max(m, s.sortOrder),
        -1,
      )
      const sceneIds = images.map(() => sceneId())
      const scenes: {
        id: string
        objectKey: string
        thumbObjectKey?: string | null
        name: string
        sortOrder: number
      }[] = Array.from({ length: images.length })

      const { failures } = await runUpload({
        token,
        label: detail.name,
        files: images,
        kind: 'image',
        imageSetId: detail.id,
        sceneIds,
        onUploaded: (result) => {
          const file = images[result.index]!
          scenes[result.index] = {
            id: sceneIds[result.index]!,
            objectKey: result.objectKey,
            thumbObjectKey: result.thumbObjectKey,
            name:
              file.name.replace(/\.[^.]+$/, '') ||
              `场景 ${base + result.index + 2}`,
            sortOrder: base + result.index + 1,
          }
        },
      })

      const ready = scenes.filter(Boolean)
      if (ready.length === 0) {
        throw new Error(failures[0] || '上传失败')
      }
      if (failures.length > 0 && ready.length < images.length) {
        throw new Error(failures[0] || '部分场景上传失败')
      }

      const next = await registerImageSetScenes(
        token,
        detail.id,
        { scenes: ready },
        crypto.randomUUID(),
      )
      setDetail(next)
      onChanged?.()
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeSet() {
    if (!detail) return
    if (!window.confirm(`删除整套「${detail.name}」？此操作不可恢复。`)) return
    setBusy(true)
    try {
      const token = requireToken()
      await deleteImageSet(token, detail.id, crypto.randomUUID())
      onDeleted?.()
      onBack()
    } catch (err) {
      setError(onError(err))
      setBusy(false)
    }
  }

  function openPreview(sc: ImageSetScene) {
    const full = displayFullUrl({
      imageUrl: sc.imageUrl,
      thumbUrl: sc.thumbUrl,
    })
    if (!full) return
    const url = resolveSignedMediaUrl(sc.objectKey, full)
    if (!url) return
    setPreviewUrl(url)
  }

  return (
    <div className={imagegenStyles.setDetail}>
      <div className={imagegenStyles.setDetailHead}>
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          返回套图墙
        </Button>
        <div className={imagegenStyles.setDetailTitleBlock}>
          <h2 className={imagegenStyles.setDetailTitle}>
            {detail?.name ?? '套图详情'}
          </h2>
          <p className={imagegenStyles.setDetailMeta}>
            {detail?.group ?? ''}
            {detail ? ` · ${detail.count} 张` : ''}
          </p>
        </div>
        <div className={imagegenStyles.setDetailActions}>
          <label className={styles.fileBtnInline}>
            添加图片
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple
              hidden
              disabled={busy || !detail}
              onChange={(e) => {
                void addFiles(filesFromList(e.target.files))
                e.target.value = ''
              }}
            />
          </label>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void removeSet()}
          >
            删除套图
          </Button>
        </div>
      </div>

      {loading ? (
        <p className={imagegenStyles.loading}>正在载入套图…</p>
      ) : error ? (
        <p className={imagegenStyles.empty} role="alert">
          {error}
        </p>
      ) : !detail ? (
        <p className={imagegenStyles.empty}>套图不存在</p>
      ) : (
        <>
          <div className={styles.manageMeta}>
            <Field label="名称" htmlFor="iset-edit-name">
              <Input
                id="iset-edit-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => void saveMeta()}
                disabled={busy}
              />
            </Field>
          </div>

          {detail.scenes.length === 0 ? (
            <p className={imagegenStyles.empty}>该套暂无场景 — 点击上方添加图片</p>
          ) : (
            <ul className={styles.sceneGrid} aria-label="套图场景">
              {[...detail.scenes]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((sc, index, ordered) => {
                  const editing = editingSceneId === sc.id
                  const gridThumb = displayThumbUrl({
                    thumbUrl: sc.thumbUrl,
                    imageUrl: sc.imageUrl,
                  })
                  return (
                    <li key={sc.id} className={styles.sceneCard}>
                      <div className={styles.sceneMedia}>
                        <button
                          type="button"
                          className={styles.sceneHit}
                          aria-label={`预览 ${sc.name}`}
                          onClick={() => openPreview(sc)}
                        >
                          {gridThumb ? (
                            <img src={gridThumb} alt="" loading="lazy" />
                          ) : (
                            <span className={styles.scenePh} />
                          )}
                        </button>
                        <div className={styles.sceneActs}>
                          <IconButton
                            className={styles.sceneAct}
                            icon={Eye}
                            iconSize={14}
                            aria-label="预览"
                            onClick={() => openPreview(sc)}
                          />
                          <IconButton
                            className={styles.sceneAct}
                            icon={ChevronUp}
                            iconSize={14}
                            aria-label="上移"
                            disabled={busy || index === 0}
                            onClick={() => void moveScene(sc, -1)}
                          />
                          <IconButton
                            className={styles.sceneAct}
                            icon={ChevronDown}
                            iconSize={14}
                            aria-label="下移"
                            disabled={busy || index === ordered.length - 1}
                            onClick={() => void moveScene(sc, 1)}
                          />
                          <IconButton
                            className={styles.sceneAct}
                            icon={Trash}
                            iconSize={14}
                            aria-label={`删除 ${sc.name}`}
                            disabled={busy}
                            onClick={() => void removeScene(sc)}
                          />
                        </div>
                      </div>
                      <div className={styles.sceneMeta}>
                        {editing ? (
                          <form
                            className={styles.sceneRename}
                            onSubmit={(e) => {
                              e.preventDefault()
                              void renameScene(sc, sceneDraft)
                            }}
                          >
                            <Input
                              value={sceneDraft}
                              onChange={(e) => setSceneDraft(e.target.value)}
                              aria-label="场景名称"
                              autoFocus
                              disabled={busy}
                              onBlur={() => void renameScene(sc, sceneDraft)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault()
                                  setEditingSceneId(null)
                                }
                              }}
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            className={styles.sceneName}
                            disabled={busy}
                            onClick={() => {
                              setEditingSceneId(sc.id)
                              setSceneDraft(sc.name)
                            }}
                          >
                            {sc.name}
                          </button>
                        )}
                        <span className={styles.sceneIndex}>
                          {index + 1}/{ordered.length}
                        </span>
                      </div>
                    </li>
                  )
                })}
            </ul>
          )}
        </>
      )}

      <ImageLightbox
        label="套图预览"
        preview={previewUrl ? { url: previewUrl, alt: '' } : null}
        onClose={() => setPreviewUrl(null)}
      />
    </div>
  )
}
