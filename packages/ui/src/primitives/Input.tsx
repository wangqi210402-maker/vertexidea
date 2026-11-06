import type { InputHTMLAttributes } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...rest }: InputProps) {
  return <input className={cx(styles.input, className)} {...rest} />;
}
