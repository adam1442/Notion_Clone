import { forwardRef, type InputHTMLAttributes } from 'react';
import styles from './Input.module.css';
import { cx } from './cx';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

/** Callers must supply an accessible name via `aria-label` or an associated <label>. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cx(styles['input'], className)}
      {...rest}
    />
  );
});
