import type { InputHTMLAttributes } from 'react';
import { Search, X } from '../icons';
import { cx } from '../utils/cx';
import { IconButton } from './IconButton';
import styles from './primitives.module.css';

export type SearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  onClear?: () => void;
};

export function SearchField({ className, onClear, value, ...rest }: SearchFieldProps) {
  const showClear = onClear && value != null && String(value).length > 0;

  return (
    <label className={cx(styles.searchField, className)}>
      <Search size={16} aria-hidden />
      <input className={styles.searchInput} type="search" value={value} {...rest} />
      {showClear ? (
        <IconButton icon={X} aria-label="清除搜索" onClick={onClear} iconSize={14} />
      ) : null}
    </label>
  );
}
