import type { ButtonHTMLAttributes } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
};

export function Chip({ active = false, className, type = 'button', ...rest }: ChipProps) {
  return (
    <button
      type={type}
      className={cx(styles.chip, active && styles.chipOn, className)}
      aria-pressed={active}
      {...rest}
    />
  );
}
