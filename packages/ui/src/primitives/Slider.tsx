import {
  useCallback,
  useMemo,
  type ChangeEvent,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { cx } from '../utils/cx'
import styles from './primitives.module.css'

export type SliderProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange'
> & {
  value: number
  onValueChange?: (value: number) => void
  /** Optional trailing label (e.g. `8s`). */
  valueLabel?: ReactNode
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, n))
}

/**
 * Light monochrome range control — `appearance: none` track + thumb.
 * Filled portion uses `--vi-slider-pct` for progress paint.
 */
export function Slider({
  value,
  onValueChange,
  valueLabel,
  min = 0,
  max = 100,
  step = 1,
  className,
  disabled,
  id,
  ...rest
}: SliderProps) {
  const minN = Number(min)
  const maxN = Number(max)
  const span = maxN - minN
  const pct = useMemo(
    () => clampPct(span === 0 ? 0 : ((Number(value) - minN) / span) * 100),
    [value, minN, span],
  )

  const onChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      onValueChange?.(Number(e.target.value))
    },
    [onValueChange],
  )

  const style = {
    ['--vi-slider-pct' as string]: `${pct}%`,
  } as CSSProperties

  return (
    <div
      className={cx(styles.slider, disabled && styles.sliderDisabled, className)}
      data-disabled={disabled ? '' : undefined}
    >
      <input
        {...rest}
        id={id}
        type="range"
        className={styles.sliderInput}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={onChange}
        style={style}
        aria-valuemin={minN}
        aria-valuemax={maxN}
        aria-valuenow={Number(value)}
        aria-valuetext={typeof valueLabel === 'string' ? valueLabel : undefined}
      />
      {valueLabel != null ? (
        <span className={styles.sliderValue} aria-hidden>
          {valueLabel}
        </span>
      ) : null}
    </div>
  )
}
