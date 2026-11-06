import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type ViewportProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  /** Fixed-height chrome band above the scrollable main pane (e.g. credits). */
  header?: ReactNode;
};

export function Viewport({ children, header, className, ...rest }: ViewportProps) {
  return (
    <section className={cx(styles.viewport, className)} {...rest}>
      {header}
      <div className={styles.viewportMain}>{children}</div>
    </section>
  );
}
