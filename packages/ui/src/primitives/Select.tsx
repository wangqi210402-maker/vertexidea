import {
  Children,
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

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size'
> & {
  children?: ReactNode;
};

type OptionItem = {
  value: string;
  label: string;
  disabled: boolean;
};

function readOption(node: ReactElement): OptionItem | null {
  if (typeof node.type !== 'string' || node.type !== 'option') return null;
  const props = node.props as {
    value?: string | number;
    disabled?: boolean;
    children?: ReactNode;
  };
  const label = String(props.children ?? props.value ?? '');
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

export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  id,
  name,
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
      if (!open) setOpen(true);
      else if (e.key === 'Enter' || e.key === ' ') selectAt(activeIndex);
      else moveActive(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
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
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <span className={styles.selectValue}>{selectedLabel}</span>
        <ChevronDown size={14} className={styles.selectChevron} aria-hidden />
      </button>

      {open ? (
        <ul
          ref={listRef}
          id={listboxId}
          className={styles.selectPanel}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${listboxId}-opt-${activeIndex}`}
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
