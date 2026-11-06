import type { HTMLAttributes } from 'react';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type AvatarProps = HTMLAttributes<HTMLDivElement> & {
  name?: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function Avatar({ name = '', src, size = 'md', className, ...rest }: AvatarProps) {
  return (
    <div
      className={cx(
        styles.avatar,
        size === 'sm' && styles.avatarSm,
        size === 'lg' && styles.avatarLg,
        className,
      )}
      aria-label={name || undefined}
      {...rest}
    >
      {src ? <img className={styles.avatarImg} src={src} alt="" /> : initials(name)}
    </div>
  );
}
