import type { ReactNode } from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label?: ReactNode;
  disabled?: boolean;
  /** Label left, switch right, full width (settings rows). */
  block?: boolean;
  'aria-label'?: string;
}

/** Boolean setting switch (use `Checkbox` for items in lists). */
export function Switch({ checked, onChange, label, disabled, block, ...rest }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} className="switch" data-block={block || undefined} onClick={() => onChange(!checked)} {...rest}>
      {label !== undefined && <span className="switch-label">{label}</span>}
      <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
    </button>
  );
}
