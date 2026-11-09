import { useEffect, useMemo, useState } from 'react'
import type {
  ProductSetDetail as ProductSetDetailDto,
  ProductSetScene,
} from '@vertexidea/shared'
import { Button, cx } from '@vertexidea/ui'
import { fetchProductSet } from '../../../api/resources'
import { MediaWall, mediaWallAct } from '../../../components/MediaWall'
import { useApiGuard } from '../../../hooks/useApiGuard'
import { JobOutputLightbox } from '../../jobs/JobOutputLightbox'
import styles from '../imagegen.module.css'

type Props = {
  group: string
  setId: string
  onBack: () => void
  onConfirm?: (payload: {
    set: ProductSetDetailDto
    scenes: ProductSetScene[]
  }) => void
}

export function ProductSetDetail({
  group,
  setId,
  onBack,
  onConfirm,
}: Props) {
  const { requireToken, onError } = useApiGuard()
  const [detail, setDetail] = useState<ProductSetDetailDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setSelectedIds(new Set())
    void (async () => {
      try {
        const token = requireToken()
        const data = await fetchProductSet(token, group, setId)
        if (cancelled) return
        setDetail(data)
        setSelectedIds(
          new Set(data.scenes.map((sc, i) => `${sc.name}-${i}`)),
        )
      } catch (err) {
        if (!cancelled) setError(onError(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [group, setId, requireToken, onError])

  const wallItems = useMemo(() => {
    if (!detail) return []
    return detail.scenes.map((sc, i) => {
      const id = `${sc.name}-${i}`
      return {
        id,
        title: sc.name,
        thumbUrl: sc.thumbUrl,
        selected: selectedIds.has(id),
      }
    })
  }, [detail, selectedIds])

  const total = detail?.scenes.length ?? 0
  const selectedCount = selectedIds.size
  const allSelected = total > 0 && selectedCount === total

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAll = () => {
    if (!detail) return
    setSelectedIds(
      new Set(detail.scenes.map((sc, i) => `${sc.name}-${i}`)),
    )
  }

  const clearAll = () => setSelectedIds(new Set())

  const selectedScenes = useMemo((): ProductSetScene[] => {
    if (!detail) return []
    return detail.scenes.filter((_, i) => {
      const id = `${detail.scenes[i]!.name}-${i}`
      return selectedIds.has(id)
    })
  }, [detail, selectedIds])

  const confirm = () => {
    if (!detail || selectedScenes.length === 0) return
    onConfirm?.({ set: detail, scenes: selectedScenes })
  }

  return (
    <div className={styles.setDetail}>
      <div className={styles.setDetailHead}>
        <Button variant="ghost" onClick={onBack}>
          返回套图墙
        </Button>
        <div className={styles.setDetailTitleBlock}>
          <h2 className={styles.setDetailTitle}>
            {detail?.name ?? setId}
          </h2>
          <p className={styles.setDetailMeta}>
            {group}
            {detail ? ` · ${detail.count} 张` : ''}
            {total > 0 ? ` · 已选 ${selectedCount}` : ''}
          </p>
        </div>
        {total > 0 ? (
          <div className={styles.setDetailActions}>
            <Button
              size="sm"
              variant="ghost"
              onClick={allSelected ? clearAll : selectAll}
            >
              {allSelected ? '取消全选' : '全选'}
            </Button>
            {selectedCount > 0 && !allSelected ? (
              <Button size="sm" variant="ghost" onClick={clearAll}>
                清空
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {loading ? (
        <p className={styles.loading}>正在载入套图…</p>
      ) : error ? (
        <p className={styles.empty} role="alert">
          {error}
        </p>
      ) : !detail || detail.scenes.length === 0 ? (
        <p className={styles.empty}>该套暂无场景</p>
      ) : (
        <>
          <p className={styles.setSelectHint}>
            点击卡片选择场景；悬停预览可缩放、拖拽平移
          </p>
          <MediaWall
            aria-label="套图场景"
            selectable
            items={wallItems}
            onItemClick={(item) => toggleOne(item.id)}
            renderActions={(item) => {
              const idx = wallItems.findIndex((x) => x.id === item.id)
              const sc = detail.scenes[idx]
              if (!sc) return null
              return (
                <button
                  type="button"
                  className={mediaWallAct.act}
                  onClick={() =>
                    setPreviewUrl(sc.imageUrl ?? sc.thumbUrl)
                  }
                >
                  预览
                </button>
              )
            }}
          />
          <div
            className={cx(
              styles.setSelectBar,
              selectedCount === 0 && styles.setSelectBarEmpty,
            )}
            role="status"
          >
            <div className={styles.setSelectBarMeta}>
              <strong>
                已选 {selectedCount}
                <span className={styles.setSelectBarTotal}> / {total}</span>
              </strong>
              <span className={styles.setSelectBarHint}>
                {selectedCount === 0
                  ? '至少选择 1 张场景'
                  : allSelected
                    ? '将使用本套全部场景'
                    : '将只使用勾选的场景'}
              </span>
            </div>
            <div className={styles.setSelectBarActs}>
              <Button
                size="sm"
                variant="ghost"
                onClick={allSelected ? clearAll : selectAll}
              >
                {allSelected ? '取消全选' : '全选'}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={selectedCount === 0}
                onClick={confirm}
              >
                确认选用
              </Button>
            </div>
          </div>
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
