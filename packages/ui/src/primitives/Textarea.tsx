import type { TextareaHTMLAttributes } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...rest }: TextareaProps) {
  return <textarea className={cx(styles.textarea, className)} {...rest} />;
}
