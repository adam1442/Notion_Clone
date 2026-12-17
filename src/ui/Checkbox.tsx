import type { ReactNode } from 'react';
import { UiIcon } from './icons/UiIcon';

export interface CheckboxProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label?: ReactNode;
  disabled?: boolean;
}

export function Checkbox({ checked, onChange, label, disabled }: CheckboxProps) {
  return (
    <label className="checkbox" data-disabled={disabled || undefined}>
      <input type="checkbox" className="sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="checkbox-box" aria-hidden>
        {checked && <UiIcon name="check" size={12} strokeWidth={2.4} />}
      </span>
      {label !== undefined && <span>{label}</span>}
    </label>
  );
}
