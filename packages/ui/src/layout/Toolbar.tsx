import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type ToolbarProps = HTMLAttributes<HTMLDivElement> & {
  start?: ReactNode;
  end?: ReactNode;
  children?: ReactNode;
};

export function Toolbar({ start, end, children, className, ...rest }: ToolbarProps) {
  return (
    <div className={cx(styles.toolbar, className)} {...rest}>
      <div className={styles.toolbarStart}>{start ?? children}</div>
      {end != null ? <div className={styles.toolbarEnd}>{end}</div> : null}
    </div>
  );
}
