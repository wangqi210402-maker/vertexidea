import type { ReactNode } from 'react';
import { useEffect, useEffectEvent } from 'react';
import { X } from '../icons';
import { cx } from '../utils/cx';
import { IconButton } from './IconButton';
import styles from './primitives.module.css';

export type DialogSize = 'sm' | 'md' | 'lg';

export type DialogProps = {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: DialogSize;
  className?: string;
};

const SIZE_CLASS: Record<DialogSize, string | undefined> = {
  sm: styles.dialogSm,
  md: undefined,
  lg: styles.dialogLg,
};

export function Dialog({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  size = 'md',
  className,
}: DialogProps) {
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

  return (
    <div className={styles.dialogRoot} role="presentation">
      <button
        type="button"
        className={styles.dialogBackdrop}
        aria-label="关闭对话框"
        onClick={onClose}
      />
      <div
        className={cx(styles.dialogPanel, SIZE_CLASS[size], className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vi-dialog-title"
      >
        <header className={styles.dialogHeader}>
          <div className={styles.dialogHeading}>
            <h2 id="vi-dialog-title" className={styles.dialogTitle}>
              {title}
            </h2>
            {description != null ? (
              <p className={styles.dialogDesc}>{description}</p>
            ) : null}
          </div>
          <IconButton icon={X} aria-label="关闭" onClick={onClose} />
        </header>
        <div className={styles.dialogBody}>{children}</div>
        {footer != null ? (
          <footer className={styles.dialogFooter}>{footer}</footer>
        ) : null}
      </div>
    </div>
  );
}
