import type { HTMLAttributes } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
  dot?: boolean;
};

export function Badge({
  tone = 'neutral',
  dot = false,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={cx(
        styles.badge,
        tone === 'accent' && styles.badgeAccent,
        tone === 'ok' && styles.badgeOk,
        tone === 'warn' && styles.badgeWarn,
        tone === 'danger' && styles.badgeDanger,
        className,
      )}
      {...rest}
    >
      {dot ? <span className={styles.badgeDot} aria-hidden /> : null}
      {children}
    </span>
  );
}
