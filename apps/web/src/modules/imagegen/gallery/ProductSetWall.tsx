import { useMemo } from 'react'
import {
  displayCompactThumbUrl,
  signedMediaPinKey,
  type ProductSetDetail as ProductSetDetailDto,
  type ProductSetScene,
} from '@vertexidea/shared'
import {
  Badge,
  IconButton,
  Refresh,
  SearchField,
  Select,
} from '@vertexidea/ui'
import { MediaWall } from '../../../components/MediaWall'
import { MediaWallSkeleton } from '../../../components/MediaWallSkeleton'
import { ProductSetDetail } from '../products/ProductSetDetail'
import styles from '../imagegen.module.css'
import { useProductSetWall } from './useProductSetWall'

export type ProductSetConfirmPayload = {
  set: ProductSetDetailDto
  scenes: ProductSetScene[]
}

type Props = {
  onConfirmScenes?: (payload: ProductSetConfirmPayload) => void
}

/**
 * Stable product-set gallery — not keyed by imagegen feature.
 * Owns list/detail/`?set=` and fetch lifecycle via useProductSetWall.
 */
export function ProductSetWall({ onConfirmScenes }: Props) {
  const wall = useProductSetWall()

  const wallItems = useMemo(
    () =>
      wall.sets.map((set) => ({
        id: `${set.group}/${set.id}`,
        title: set.name,
        thumbUrl: displayCompactThumbUrl({ coverUrl: set.coverUrl }),
        thumbObjectKey: signedMediaPinKey(set.coverKey),
        meta: `${set.group} · ${set.count} 张`,
      })),
    [wall.sets],
  )

  return (
    <>
      <div className={styles.galleryHead}>
        <div className={styles.galleryLabel}>商品套图</div>
        <div className={styles.tools}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            onClick={() => wall.refresh()}
          />
          <Badge tone="neutral">
            {wall.loading ? '加载中…' : `${wall.sets.length}`}
          </Badge>
          <div className={styles.search}>
            <SearchField
              value={wall.query}
              onChange={(e) => wall.setQuery(e.target.value)}
              placeholder="搜索套图"
              aria-label="搜索套图"
              onClear={() => wall.setQuery('')}
            />
          </div>
          <Select
            aria-label="类目"
            value={wall.category}
            onChange={(e) => wall.setCategory(e.target.value)}
          >
            <option value="all">全部类目</option>
            {wall.groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {wall.error && !wall.hasSets ? (
        <p className={styles.empty} role="alert">
          {wall.error}
        </p>
      ) : wall.activeSet ? (
        <ProductSetDetail
          group={wall.activeSet.group}
          setId={wall.activeSet.id}
          onBack={wall.closeSet}
          onConfirm={(payload) => {
            // Close detail first so parent can scroll to composer without detail height.
            wall.closeSet()
            onConfirmScenes?.(payload)
          }}
        />
      ) : !wall.hasSets && wall.loading ? (
        <MediaWallSkeleton />
      ) : !wall.hasSets ? (
        <p className={styles.empty} role="status">
          {wall.query.trim()
            ? '没有匹配的套图'
            : '暂无套图目录 — 请先运行 pnpm upload:aicgy-tos'}
        </p>
      ) : (
        <MediaWall
          aria-label="商品套图"
          items={wallItems}
          onItemClick={(item) => wall.openSet(item.id)}
        />
      )}
    </>
  )
}
