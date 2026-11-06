import type { ButtonHTMLAttributes, ComponentType } from 'react';
import type { IconProps } from '../icons/createIcon';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & {
  icon: ComponentType<IconProps>;
  'aria-label': string;
  active?: boolean;
  variant?: 'ghost' | 'outline';
  iconSize?: number;
};

export function IconButton({
  icon: Icon,
  active = false,
  variant = 'ghost',
  iconSize = 18,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.iconBtn,
        variant === 'ghost' && styles.iconBtnGhost,
        variant === 'outline' && styles.iconBtnOutline,
        active && styles.iconBtnActive,
        className,
      )}
      {...rest}
    >
      <Icon size={iconSize} />
    </button>
  );
}
