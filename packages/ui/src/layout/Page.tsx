import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type PageProps = HTMLAttributes<HTMLElement> & {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
};

export function Page({
  title,
  description,
  actions,
  children,
  className,
  ...rest
}: PageProps) {
  const showHeader = title != null || description != null || actions != null;

  return (
    <main className={cx(styles.page, className)} {...rest}>
      {showHeader ? (
        <header className={styles.pageHeader}>
          <div>
            {title != null ? <h1 className={styles.pageTitle}>{title}</h1> : null}
            {description != null ? (
              <p className={styles.pageDescription}>{description}</p>
            ) : null}
          </div>
          {actions}
        </header>
      ) : null}
      {children}
    </main>
  );
}
