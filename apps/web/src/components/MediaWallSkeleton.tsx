import { Skeleton, cx } from '@vertexidea/ui'
import {
  CATALOG_WALL_ASPECT,
  wallAspectRatio,
  type MediaWallVariant,
} from './MediaWall'
import styles from './media-wall.module.css'

const DEFAULT_COUNT = 10

export type MediaWallSkeletonProps = {
  count?: number
  /** Match MediaWall layout; default masonry. */
  variant?: MediaWallVariant
  /** Fixed aspect for grid skeleton cells (ignored for masonry). */
  aspectRatio?: string
  className?: string
  'aria-label'?: string
}

/** Placeholder matching MediaWall column / grid layout. */
export function MediaWallSkeleton({
  count = DEFAULT_COUNT,
  variant = 'masonry',
  aspectRatio = CATALOG_WALL_ASPECT,
  className,
  'aria-label': ariaLabel = '正在载入套图',
}: MediaWallSkeletonProps) {
  return (
    <div
      className={cx(
        styles.wall,
        variant === 'grid' && styles.wallGrid,
        className,
      )}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.skeletonCard}>
          <Skeleton
            className={styles.skeletonBone}
            width="100%"
            rounded="md"
            style={{
              aspectRatio:
                variant === 'grid' ? aspectRatio : wallAspectRatio(`sk-${i}`),
            }}
          />
        </div>
      ))}
    </div>
  )
}
