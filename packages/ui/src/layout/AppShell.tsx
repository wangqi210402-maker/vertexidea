import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type AppShellProps = HTMLAttributes<HTMLDivElement> & {
  sidebar: ReactNode;
  children: ReactNode;
};

export function AppShell({ sidebar, children, className, ...rest }: AppShellProps) {
  return (
    <div className={cx(styles.shell, className)} {...rest}>
      {sidebar}
      {children}
    </div>
  );
}
