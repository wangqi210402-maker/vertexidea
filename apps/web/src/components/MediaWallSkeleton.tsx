import { Skeleton, cx } from '@vertexidea/ui'
import { wallAspectRatio } from './MediaWall'
import styles from './media-wall.module.css'

const DEFAULT_COUNT = 10

export type MediaWallSkeletonProps = {
  count?: number
  className?: string
  'aria-label'?: string
}

/** Masonry placeholder matching MediaWall column layout. */
export function MediaWallSkeleton({
  count = DEFAULT_COUNT,
  className,
  'aria-label': ariaLabel = '正在载入套图',
}: MediaWallSkeletonProps) {
  return (
    <div
      className={cx(styles.wall, className)}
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
            style={{ aspectRatio: wallAspectRatio(`sk-${i}`) }}
          />
        </div>
      ))}
    </div>
  )
}
