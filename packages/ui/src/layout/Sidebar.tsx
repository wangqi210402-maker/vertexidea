import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import type { IconProps } from '../icons/createIcon';
import { cx } from '../utils/cx';
import styles from './layout.module.css';

export type SidebarNavItem = {
  id: string;
  label: string;
  icon?: ComponentType<IconProps>;
  active?: boolean;
  onSelect?: () => void;
  href?: string;
};

export type SidebarNavGroup = {
  id: string;
  label?: string;
  items: SidebarNavItem[];
};

export type SidebarProps = HTMLAttributes<HTMLElement> & {
  brand?: ReactNode;
  brandMark?: string;
  brandTag?: string;
  groups: SidebarNavGroup[];
  footer?: ReactNode;
};

export function Sidebar({
  brand,
  brandMark = 'vertexidea',
  brandTag = '',
  groups,
  footer,
  className,
  ...rest
}: SidebarProps) {
  return (
    <aside className={cx(styles.sidebar, className)} {...rest}>
      <div className={styles.sidebarBrand}>
        {brand ?? (
          <>
            <span className={styles.brandMark}>{brandMark}</span>
            {brandTag ? <span className={styles.brandTag}>{brandTag}</span> : null}
          </>
        )}
      </div>
      <nav className={styles.sidebarNav} aria-label="主导航">
        {groups.map((group) => (
          <div key={group.id} className={styles.navGroup}>
            {group.label ? <div className={styles.navGroupLabel}>{group.label}</div> : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const classNameItem = cx(styles.navItem, item.active && styles.navItemActive);
              const content = (
                <>
                  {Icon ? <Icon className={styles.navItemIcon} size={16} /> : null}
                  <span className={styles.navItemLabel}>{item.label}</span>
                </>
              );
              if (item.href) {
                return (
                  <a
                    key={item.id}
                    className={classNameItem}
                    href={item.href}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={(event) => {
                      if (item.onSelect) {
                        event.preventDefault();
                        item.onSelect();
                      }
                    }}
                  >
                    {content}
                  </a>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  className={classNameItem}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={item.onSelect}
                >
                  {content}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      {footer ? <div className={styles.sidebarFoot}>{footer}</div> : null}
    </aside>
  );
}
