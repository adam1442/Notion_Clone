import * as RadioGroup from '@radix-ui/react-radio-group';
import type { ReactNode } from 'react';
import styles from './SegmentedControl.module.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible name when `label` is not plain text (e.g. a colour swatch). */
  ariaLabel?: string;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  variant?: 'segmented' | 'swatch';
}

/** Single-choice setting rendered as a radio group (arrow keys + roving focus from Radix). */
export function SegmentedControl<T extends string>({
  label,
  value,
  onValueChange,
  options,
  variant = 'segmented',
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup.Root
      aria-label={label}
      className={variant === 'swatch' ? styles['swatches'] : styles['segmented']}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          aria-label={option.ariaLabel}
          data-accent={variant === 'swatch' ? option.value : undefined}
          className={variant === 'swatch' ? styles['swatch'] : styles['segment']}
        >
          {option.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
