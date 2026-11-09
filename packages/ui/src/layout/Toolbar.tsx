import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type ToolbarProps = HTMLAttributes<HTMLDivElement> & {
  start?: ReactNode;
  end?: ReactNode;
  children?: ReactNode;
  /** plain = open row; rail = search/filter strip used on catalog pages */
  variant?: 'plain' | 'rail';
};

export function Toolbar({
  start,
  end,
  children,
  className,
  variant = 'plain',
  ...rest
}: ToolbarProps) {
  return (
    <div
      className={cx(
        styles.toolbar,
        variant === 'rail' && styles.toolbarRail,
        className,
      )}
      {...rest}
    >
      <div className={styles.toolbarStart}>{start ?? children}</div>
      {end != null ? <div className={styles.toolbarEnd}>{end}</div> : null}
    </div>
  );
}

export function ToolbarRule() {
  return <span className={styles.toolbarRule} aria-hidden />;
}

export function ToolbarCount({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return <span className={cx(styles.toolbarCount, className)}>{children}</span>;
}
