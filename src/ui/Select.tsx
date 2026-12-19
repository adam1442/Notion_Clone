import { Children, Fragment, isValidElement, useRef, type ButtonHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from 'react';
import { UiIcon } from './icons/UiIcon';
import { showMenuBelow, type MenuItem } from './menuStore';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'value' | 'defaultValue' | 'children'>;

export interface SelectProps extends ButtonProps {
  options: readonly SelectOption[];
  value: string;
  onChange(value: string): void;
  placeholder?: string;
}

const esc = (s: string): string => s.replace(/&/g, '&&');

/**
 * Styled dropdown built on the shared menu (keyboard: Enter/Space/Up/Down open it, then the menu's own navigation + type-ahead;
 * menus with more than 12 entries get the filter field). Replaces every native <select>.
 */
export function Select({ options, value, onChange, placeholder, className, onClick, onKeyDown, disabled, ...rest }: SelectProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);

  const open = (): void => {
    const btn = ref.current;
    if (!btn || disabled) return;
    const items: MenuItem[] = options.map((o, i) => ({
      id: `opt${i}`,
      label: esc(o.label === '' ? '(none)' : o.label),
      radio: true,
      checked: o.value === value,
      disabled: o.disabled,
      run: () => onChange(o.value),
    }));
    showMenuBelow(btn, items, { minWidth: btn.offsetWidth, filter: { placeholder: 'Search…', minItems: 12 }, dynamic: true });
  };

  return (
    <button
      ref={ref}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={false}
      aria-controls={undefined}
      disabled={disabled}
      className={`input dd${className ? ` ${className}` : ''}`}
      onClick={(e: ReactMouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        open();
      }}
      onKeyDown={(e: ReactKeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(e);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          open();
        }
      }}
      {...rest}
    >
      <span className="dd-value" data-placeholder={current ? undefined : 'true'}>{current ? current.label : (placeholder ?? '')}</span>
      <UiIcon name="chevron-down" size={16} className="dd-chev" />
    </button>
  );
}

/* ---- Drop-in replacement for a native <select> with <option> children (same `e.target.value` handler shape) ---- */

const textOf = (n: ReactNode): string => {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(textOf).join('');
  if (isValidElement(n)) return textOf((n.props as { children?: ReactNode }).children);
  return '';
};

type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode };

function collect(children: ReactNode, out: SelectOption[]): void {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<OptionProps>;
    if (el.type === 'option') {
      const label = textOf(el.props.children);
      out.push({ value: String(el.props.value ?? label), label, disabled: el.props.disabled });
    } else if (el.type === 'optgroup' || el.type === Fragment) collect(el.props.children, out);
  });
}

export interface DropdownChange {
  target: { value: string };
  currentTarget: { value: string };
}

export interface DropdownProps extends ButtonProps {
  value?: string | number | readonly string[];
  onChange?(e: DropdownChange): void;
  children?: ReactNode;
}

export function Dropdown({ value, onChange, children, ...rest }: DropdownProps) {
  const options: SelectOption[] = [];
  collect(children, options);
  const v = Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
  return <Select {...rest} options={options} value={v} onChange={(next) => onChange?.({ target: { value: next }, currentTarget: { value: next } })} />;
}
