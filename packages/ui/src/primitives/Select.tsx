import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Check, ChevronDown } from '../icons';
import { cx } from '../utils/cx';
import styles from './primitives.module.css';

export type SelectPlacement = 'bottom' | 'top' | 'auto';

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size'
> & {
  children?: ReactNode;
  /** Preferred panel side. `auto` flips when space below the trigger is insufficient. */
  placement?: SelectPlacement;
};

type OptionItem = {
  value: string;
  label: string;
  disabled: boolean;
};

function flattenOptionLabel(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenOptionLabel).join('');
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return flattenOptionLabel(props.children);
  }
  return '';
}

function readOption(node: ReactElement): OptionItem | null {
  if (typeof node.type !== 'string' || node.type !== 'option') return null;
  const props = node.props as {
    value?: string | number;
    disabled?: boolean;
    children?: ReactNode;
  };
  const fromChildren = flattenOptionLabel(props.children);
  const label =
    fromChildren ||
    (props.value !== undefined && props.value !== null
      ? String(props.value)
      : '');
  const value =
    props.value !== undefined && props.value !== null
      ? String(props.value)
      : label;
  return { value, label, disabled: Boolean(props.disabled) };
}

function collectOptions(children: ReactNode): OptionItem[] {
  const items: OptionItem[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    // <>...</> / Fragment must be flattened — otherwise options are dropped.
    if (child.type === Fragment) {
      const fragProps = child.props as { children?: ReactNode };
      items.push(...collectOptions(fragProps.children));
      return;
    }
    if (child.type === 'optgroup') {
      const groupProps = child.props as { children?: ReactNode };
      items.push(...collectOptions(groupProps.children));
      return;
    }
    const opt = readOption(child);
    if (opt) items.push(opt);
  });
  return items;
}

function emitChange(
  onChange: SelectProps['onChange'] | undefined,
  name: string | undefined,
  next: string,
) {
  if (!onChange) return;
  const target = { value: next, name: name ?? '' } as HTMLSelectElement;
  const event = {
    target,
    currentTarget: target,
  } as ChangeEvent<HTMLSelectElement>;
  onChange(event);
}

const PANEL_MAX_HEIGHT = 240;
const PANEL_ITEM_ESTIMATE = 40;
const PANEL_PAD = 12;
const PANEL_GAP = 6;

function estimatePanelHeight(optionCount: number): number {
  return Math.min(
    PANEL_MAX_HEIGHT,
    Math.max(PANEL_PAD, optionCount * PANEL_ITEM_ESTIMATE + PANEL_PAD),
  );
}

function resolveSide(
  placement: SelectPlacement,
  root: HTMLElement | null,
  optionCount: number,
): 'bottom' | 'top' {
  if (placement === 'top') return 'top';
  if (placement === 'bottom') return 'bottom';
  if (!root) return 'bottom';
  const rect = root.getBoundingClientRect();
  const needed = estimatePanelHeight(optionCount) + PANEL_GAP;
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  if (spaceBelow >= needed) return 'bottom';
  if (spaceAbove > spaceBelow) return 'top';
  return 'bottom';
}

export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  id,
  name,
  placement = 'auto',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  required,
}: SelectProps) {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const options = useMemo(() => collectOptions(children), [children]);

  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = useState(() =>
    String(defaultValue ?? options[0]?.value ?? ''),
  );
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'bottom' | 'top'>('bottom');
  const [activeIndex, setActiveIndex] = useState(0);

  const current = isControlled ? String(value) : uncontrolled;
  const selected = options.find((o) => o.value === current) ?? options[0];
  const selectedLabel = selected?.label ?? '';

  const enabledIndexes = useMemo(
    () =>
      options
        .map((o, i) => (o.disabled ? -1 : i))
        .filter((i) => i >= 0),
    [options],
  );

  const close = useCallback(() => setOpen(false), []);

  const openList = useCallback(() => {
    setSide(resolveSide(placement, rootRef.current, options.length));
    setOpen(true);
  }, [options.length, placement]);

  const toggleOpen = useCallback(() => {
    if (disabled) return;
    if (open) close();
    else openList();
  }, [close, disabled, open, openList]);

  const selectAt = useCallback(
    (index: number) => {
      const item = options[index];
      if (!item || item.disabled) return;
      if (!isControlled) setUncontrolled(item.value);
      emitChange(onChange, name, item.value);
      setOpen(false);
    },
    [isControlled, name, onChange, options],
  );

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open || placement !== 'auto') return;
    const recompute = () => {
      setSide(resolveSide('auto', rootRef.current, options.length));
    };
    window.addEventListener('resize', recompute);
    window.addEventListener('scroll', recompute, true);
    return () => {
      window.removeEventListener('resize', recompute);
      window.removeEventListener('scroll', recompute, true);
    };
  }, [open, options.length, placement]);

  useEffect(() => {
    if (!open) return;
    const idx = options.findIndex((o) => o.value === current && !o.disabled);
    setActiveIndex(idx >= 0 ? idx : (enabledIndexes[0] ?? 0));
    listRef.current?.focus();
  }, [open, current, options, enabledIndexes]);

  const moveActive = (dir: 1 | -1) => {
    if (enabledIndexes.length === 0) return;
    const pos = enabledIndexes.indexOf(activeIndex);
    const nextPos =
      pos < 0
        ? 0
        : (pos + dir + enabledIndexes.length) % enabledIndexes.length;
    setActiveIndex(enabledIndexes[nextPos]!);
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) openList();
      else if (e.key === 'Enter' || e.key === ' ') selectAt(activeIndex);
      else moveActive(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openList();
      else moveActive(-1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveActive(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(-1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectAt(activeIndex);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      close();
    }
  };

  return (
    <div
      ref={rootRef}
      className={cx(styles.select, open && styles.selectOpen, className)}
      data-disabled={disabled ? '' : undefined}
    >
      <button
        type="button"
        id={id}
        className={styles.selectTrigger}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-required={required}
        onClick={toggleOpen}
        onKeyDown={onTriggerKeyDown}
      >
        <span className={styles.selectValue}>{selectedLabel}</span>
        <ChevronDown size={14} className={styles.selectChevron} aria-hidden />
      </button>

      {open ? (
        <ul
          ref={listRef}
          id={listboxId}
          className={cx(
            styles.selectPanel,
            side === 'top' && styles.selectPanelTop,
          )}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${listboxId}-opt-${activeIndex}`}
          data-placement={side}
          onKeyDown={onListKeyDown}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === current;
            const isActive = index === activeIndex;
            return (
              <li
                key={`${opt.value}-${index}`}
                id={`${listboxId}-opt-${index}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={opt.disabled || undefined}
                className={cx(
                  styles.selectOption,
                  isSelected && styles.selectOptionOn,
                  isActive && styles.selectOptionActive,
                  opt.disabled && styles.selectOptionDisabled,
                )}
                onMouseEnter={() => {
                  if (!opt.disabled) setActiveIndex(index);
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectAt(index)}
              >
                <span className={styles.selectOptionLabel}>{opt.label}</span>
                {isSelected ? (
                  <Check size={14} className={styles.selectCheck} aria-hidden />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
