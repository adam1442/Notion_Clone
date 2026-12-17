import type { InputHTMLAttributes, Ref } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
  invalid?: boolean;
}

export function Input({ className, invalid, ...rest }: InputProps) {
  return <input className={`input${className ? ` ${className}` : ''}`} aria-invalid={invalid || undefined} spellCheck={false} {...rest} />;
}
