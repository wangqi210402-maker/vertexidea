import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import type { IconProps } from '../icons/createIcon';
import { ChevronLeft, ChevronRight } from '../icons';
import { IconButton } from '../primitives';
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
  /** Icon rail. Labels stay available to assistive tech. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
};

export function Sidebar({
  brand,
  brandMark = '顶点创想',
  brandTag = '',
  groups,
  footer,
  collapsed = false,
  onToggleCollapse,
  className,
  ...rest
}: SidebarProps) {
  const toggleLabel = collapsed ? '展开导航' : '收起导航';
  return (
    <aside
      className={cx(styles.sidebar, collapsed && styles.sidebarRail, className)}
      {...rest}
    >
      <div className={cx(styles.sidebarBrand, collapsed && styles.sidebarBrandRail)}>
        <div className={styles.brandSlot}>
          {brand ?? (
            <>
              <span className={styles.brandMark}>{brandMark}</span>
              {brandTag ? <span className={styles.brandTag}>{brandTag}</span> : null}
            </>
          )}
        </div>
        {onToggleCollapse ? (
          <IconButton
            icon={collapsed ? ChevronRight : ChevronLeft}
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={!collapsed}
            iconSize={16}
            onClick={onToggleCollapse}
          />
        ) : null}
      </div>
      <nav className={styles.sidebarNav} aria-label="主导航">
        {groups.map((group) => (
          <div key={group.id} className={styles.navGroup}>
            {group.label && !collapsed ? (
              <div className={styles.navGroupLabel}>{group.label}</div>
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const classNameItem = cx(
                styles.navItem,
                collapsed && styles.navItemRail,
                item.active && styles.navItemActive,
                item.active && collapsed && styles.navItemActiveRail,
              );
              const content = (
                <>
                  {Icon ? (
                    <Icon className={styles.navItemIcon} size={16} />
                  ) : collapsed ? (
                    <span className={styles.navFallback} aria-hidden>
                      {item.label.slice(0, 1)}
                    </span>
                  ) : null}
                  <span
                    className={cx(
                      styles.navItemLabel,
                      collapsed && styles.navItemLabelHidden,
                    )}
                  >
                    {item.label}
                  </span>
                </>
              );
              if (item.href) {
                return (
                  <a
                    key={item.id}
                    className={classNameItem}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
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
                  title={collapsed ? item.label : undefined}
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
