import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type StatProps = HTMLAttributes<HTMLDivElement> & {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
};

export function Stat({ label, value, hint, className, ...rest }: StatProps) {
  return (
    <div className={cx(styles.stat, className)} {...rest}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      {hint != null ? <div className={styles.statHint}>{hint}</div> : null}
    </div>
  );
}
