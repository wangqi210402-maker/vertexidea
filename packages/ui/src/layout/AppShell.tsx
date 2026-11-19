import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type AppShellProps = HTMLAttributes<HTMLDivElement> & {
  sidebar: ReactNode;
  children: ReactNode;
  /** Dims the workbench while a narrow-viewport sidebar is open over it. */
  onScrim?: () => void;
  scrimLabel?: string;
};

export function AppShell({
  sidebar,
  children,
  className,
  onScrim,
  scrimLabel = '关闭导航',
  ...rest
}: AppShellProps) {
  return (
    <div className={cx(styles.shell, className)} {...rest}>
      {sidebar}
      {onScrim ? (
        <button type="button" className={styles.scrim} aria-label={scrimLabel} onClick={onScrim} />
      ) : null}
      {children}
    </div>
  );
}
