import type { HTMLAttributes, LabelHTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type FieldProps = HTMLAttributes<HTMLDivElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
};

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
  ...rest
}: FieldProps) {
  return (
    <div className={cx(styles.field, className)} {...rest}>
      {label != null ? (
        <label className={styles.fieldLabel} htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {hint != null ? <p className={styles.fieldHint}>{hint}</p> : null}
    </div>
  );
}

export type FieldLabelProps = LabelHTMLAttributes<HTMLLabelElement>;

export function FieldLabel({ className, ...rest }: FieldLabelProps) {
  return <label className={cx(styles.fieldLabel, className)} {...rest} />;
}
