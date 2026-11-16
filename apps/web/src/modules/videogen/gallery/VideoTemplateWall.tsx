import { useMemo } from 'react'
import type { Template } from '@vertexidea/shared'
import {
  Badge,
  IconButton,
  Refresh,
  SearchField,
  Select,
} from '@vertexidea/ui'
import { MediaWall, mediaWallAct } from '../../../components/MediaWall'
import { MediaWallSkeleton } from '../../../components/MediaWallSkeleton'
import { videogenTemplateWallItems } from '../templates/wall-items'
import styles from '../videogen.module.css'
import { useVideoTemplateWall } from './useVideoTemplateWall'

type Props = {
  selectedId?: string | null
  onApply: (template: Template) => void
}

/**
 * Shared system video-template gallery — mirrors ProductSetWall structure.
 * Owns list fetch / search / category chrome; page only supplies onApply.
 */
export function VideoTemplateWall({ selectedId, onApply }: Props) {
  const wall = useVideoTemplateWall()

  const wallItems = useMemo(
    () => videogenTemplateWallItems(wall.items, selectedId),
    [wall.items, selectedId],
  )

  const label = wall.activeCategory?.label ?? '视频模板'
  const showCategorySelect = wall.categories.length > 1

  return (
    <>
      <div className={styles.galleryHead}>
        <div className={styles.galleryLabel}>{label}</div>
        <div className={styles.galleryTools}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            onClick={() => wall.refresh()}
          />
          <Badge tone="neutral">
            {wall.loading ? '加载中…' : `${wall.items.length}`}
          </Badge>
          <div className={styles.search}>
            <SearchField
              value={wall.query}
              onChange={(e) => wall.setQuery(e.target.value)}
              placeholder="搜索模板"
              aria-label="搜索模板"
              onClear={() => wall.setQuery('')}
            />
          </div>
          {showCategorySelect ? (
            <Select
              aria-label="类目"
              value={wall.category}
              onChange={(e) => wall.setCategory(e.target.value)}
            >
              {wall.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
      </div>

      {wall.error && !wall.hasItems ? (
        <p className={styles.empty} role="alert">
          {wall.error}
        </p>
      ) : !wall.hasItems && wall.loading ? (
        <MediaWallSkeleton />
      ) : !wall.hasItems ? (
        <p className={styles.empty} role="status">
          {wall.query.trim() ? '没有匹配的模板' : '暂无视频模板'}
        </p>
      ) : (
        <MediaWall
          aria-label="视频模板"
          items={wallItems}
          onItemClick={(item) => {
            const tpl = wall.items.find((t) => t.id === item.id)
            if (tpl) onApply(tpl)
          }}
          renderActions={(item) => {
            const tpl = wall.items.find((t) => t.id === item.id)
            if (!tpl) return null
            return (
              <button
                type="button"
                className={mediaWallAct.act}
                onClick={() => onApply(tpl)}
              >
                做同款
              </button>
            )
          }}
        />
      )}
    </>
  )
}
