import { useEffect, useMemo, useState } from 'react'
import type {
  ImageSetDetail as ImageSetDetailDto,
  ImageSetGroup,
  ImageSetScene,
} from '@vertexidea/shared'
import { Button, Chip, Field, Input, cx } from '@vertexidea/ui'
import {
  deleteImageSet,
  deleteImageSetScene,
  fetchImageSet,
  registerImageSetScenes,
  updateImageSet,
  updateImageSetScene,
} from '../../api/resources'
import { uploadImageWithPreview } from '../../lib/upload-with-preview'
import {
  filesFromList,
  isUploadImage,
} from '../../lib/collect-upload-images'
import { resolveSignedMediaUrl } from '../../lib/signed-url-cache'
import { MediaWall, mediaWallAct } from '../../components/MediaWall'
import { useApiGuard } from '../../hooks/useApiGuard'
import { JobOutputLightbox } from '../jobs/JobOutputLightbox'
import imagegenStyles from '../imagegen/imagegen.module.css'
import styles from './models.module.css'

type Props = {
  setId: string
  groups: ImageSetGroup[]
  onBack: () => void
  onChanged?: () => void
  onDeleted?: () => void
}

function sceneId(): string {
  return `isc_${crypto.randomUUID().replace(/-/g, '')}`
}

export function ImageSetDetail({
  setId,
  groups,
  onBack,
  onChanged,
  onDeleted,
}: Props) {
  const { requireToken, onError } = useApiGuard()
  const [detail, setDetail] = useState<ImageSetDetailDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [groupId, setGroupId] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = async () => {
    const token = requireToken()
    const data = await fetchImageSet(token, setId)
    setDetail(data)
    setName(data.name)
    setGroupId(data.groupId)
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

  const wallItems = useMemo(() => {
    if (!detail) return []
    return detail.scenes.map((sc) => ({
      id: sc.id,
      title: sc.name,
      thumbUrl: sc.thumbUrl,
      selected: false,
    }))
  }, [detail])

  async function saveMeta() {
    if (!detail) return
    setBusy(true)
    try {
      const token = requireToken()
      const next = await updateImageSet(
        token,
        detail.id,
        {
          name: name.trim() || detail.name,
          groupId: groupId || detail.groupId,
        },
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
    if (!trimmed || trimmed === sc.name) return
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
      const scenes = await Promise.all(
        images.map(async (file, i) => {
          const id = sceneId()
          const { objectKey, thumbObjectKey } = await uploadImageWithPreview(
            token,
            file,
            'image',
            { imageSetId: detail.id, sceneId: id },
          )
          return {
            id,
            objectKey,
            thumbObjectKey,
            name: file.name.replace(/\.[^.]+$/, '') || `场景 ${base + i + 2}`,
            sortOrder: base + i + 1,
          }
        }),
      )
      const next = await registerImageSetScenes(
        token,
        detail.id,
        { scenes },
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
    const url = resolveSignedMediaUrl(
      sc.objectKey,
      sc.imageUrl ?? sc.thumbUrl,
    )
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
            <div className={styles.groupPick}>
              <span className={styles.groupPickLabel}>分类</span>
              <div className={styles.groupPickChips}>
                {groups.map((g) => (
                  <Chip
                    key={g.id}
                    active={groupId === g.id}
                    onClick={() => {
                      setGroupId(g.id)
                      void (async () => {
                        setBusy(true)
                        try {
                          const token = requireToken()
                          const next = await updateImageSet(
                            token,
                            detail.id,
                            { groupId: g.id },
                            crypto.randomUUID(),
                          )
                          setDetail(next)
                          onChanged?.()
                        } catch (err) {
                          setError(onError(err))
                        } finally {
                          setBusy(false)
                        }
                      })()
                    }}
                  >
                    {g.name}
                  </Chip>
                ))}
              </div>
            </div>
          </div>

          {detail.scenes.length === 0 ? (
            <p className={imagegenStyles.empty}>该套暂无场景 — 点击上方添加图片</p>
          ) : (
            <MediaWall
              aria-label="套图场景"
              items={wallItems}
              onItemDoubleClick={(item) => {
                const sc = detail.scenes.find((s) => s.id === item.id)
                if (sc) openPreview(sc)
              }}
              renderActions={(item) => {
                const sc = detail.scenes.find((s) => s.id === item.id)
                if (!sc) return null
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => openPreview(sc)}
                    >
                      预览
                    </button>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      disabled={busy}
                      onClick={() => void moveScene(sc, -1)}
                    >
                      上移
                    </button>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      disabled={busy}
                      onClick={() => void moveScene(sc, 1)}
                    >
                      下移
                    </button>
                    <button
                      type="button"
                      className={cx(mediaWallAct.act)}
                      disabled={busy}
                      onClick={() => {
                        const next = window.prompt('场景名称', sc.name)
                        if (next != null) void renameScene(sc, next)
                      }}
                    >
                      改名
                    </button>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      disabled={busy}
                      onClick={() => void removeScene(sc)}
                    >
                      删除
                    </button>
                  </>
                )
              }}
            />
          )}
        </>
      )}

      {previewUrl ? (
        <JobOutputLightbox
          label="套图预览"
          preview={{ url: previewUrl, alt: '' }}
          onClose={() => setPreviewUrl(null)}
        />
      ) : null}
    </div>
  )
}
