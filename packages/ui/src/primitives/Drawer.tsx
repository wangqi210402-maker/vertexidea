import type { ReactNode } from 'react';
import { useEffect, useEffectEvent } from 'react';
import { X } from '../icons';
import { cx } from '../utils/cx';
import { portalToBody } from '../utils/portal';
import { IconButton } from './IconButton';
import styles from './primitives.module.css';

export type DrawerProps = {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  className?: string;
};

export function Drawer({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  className,
}: DrawerProps) {
  const handleEscape = useEffectEvent(() => {
    onClose();
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleEscape();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return portalToBody(
    <div className={styles.drawerRoot} role="presentation">
      <button
        type="button"
        className={styles.drawerBackdrop}
        aria-label="关闭面板"
        onClick={onClose}
      />
      <aside
        className={cx(styles.drawerPanel, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vi-drawer-title"
      >
        <header className={styles.drawerHeader}>
          <div className={styles.drawerHeading}>
            <h2 id="vi-drawer-title" className={styles.drawerTitle}>
              {title}
            </h2>
            {description != null ? (
              <p className={styles.drawerDesc}>{description}</p>
            ) : null}
          </div>
          <IconButton icon={X} aria-label="关闭" onClick={onClose} />
        </header>
        <div className={styles.drawerBody}>{children}</div>
        {footer != null ? <footer className={styles.drawerFooter}>{footer}</footer> : null}
      </aside>
    </div>,
  );
}
