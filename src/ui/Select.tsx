import type { SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  options: readonly SelectOption[];
  value: string;
  onChange(value: string): void;
}

/** Native <select> styled to match: zero JS cost, full accessibility. */
export function Select({ options, value, onChange, className, ...rest }: SelectProps) {
  return (
    <select className={`input select${className ? ` ${className}` : ''}`} value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
