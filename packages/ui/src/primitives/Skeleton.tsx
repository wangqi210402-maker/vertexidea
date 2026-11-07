import type { CSSProperties, HTMLAttributes } from 'react'
import { cx } from '../utils/cx'
import styles from './primitives.module.css'

export type SkeletonRounded = 'xs' | 'sm' | 'md' | 'full'

export type SkeletonProps = HTMLAttributes<HTMLDivElement> & {
  width?: string | number
  height?: string | number
  rounded?: SkeletonRounded
}

function sizeValue(value: string | number | undefined): string | undefined {
  if (value == null) return undefined
  return typeof value === 'number' ? `${value}px` : value
}

export function Skeleton({
  width,
  height,
  rounded = 'sm',
  className,
  style,
  ...rest
}: SkeletonProps) {
  const merged: CSSProperties = {
    width: sizeValue(width),
    height: sizeValue(height),
    ...style,
  }

  return (
    <div
      className={cx(
        styles.skeleton,
        rounded === 'xs' && styles.skeletonRadiusXs,
        rounded === 'sm' && styles.skeletonRadiusSm,
        rounded === 'md' && styles.skeletonRadiusMd,
        rounded === 'full' && styles.skeletonRadiusFull,
        className,
      )}
      style={merged}
      aria-hidden
      {...rest}
    />
  )
}
