import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { cx } from '../utils/cx';
import { portalToBody } from '../utils/portal';
import { Button } from './Button';
import styles from './primitives.module.css';

export type ModalConfirmProps = {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
};

export function ModalConfirm({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  className,
}: ModalConfirmProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return portalToBody(
    <div className={styles.modalBackdrop} role="presentation" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vi-modal-title"
        className={cx(styles.modalPanel, className)}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="vi-modal-title" className={styles.modalTitle}>
          {title}
        </h2>
        {description != null ? <p className={styles.modalBody}>{description}</p> : null}
        <div className={styles.modalActions}>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
  );
}
