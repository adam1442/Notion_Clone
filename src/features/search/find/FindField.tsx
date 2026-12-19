import type { Ref } from 'react';

interface Props {
  value: string;
  onChange(v: string): void;
  className: string;
  placeholder: string;
  label: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  /** Plain Enter. Shift+Enter always inserts a line break (multi-line find/replace). */
  onEnter?(): void;
}

/** Single-line-looking text area that grows up to 5 lines; Shift+Enter inserts a line break. */
export function FindField({ value, onChange, className, placeholder, label, inputRef, onEnter }: Props) {
  const rows = Math.min(5, value.split('\n').length);
  return (
    <textarea
      ref={inputRef}
      className={`${className} fi-field`}
      dir="auto"
      rows={rows}
      spellCheck={false}
      placeholder={rows > 1 ? placeholder : `${placeholder} (Shift+Enter: new line)`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.shiftKey) return;
        e.preventDefault();
        onEnter?.();
      }}
      aria-label={label}
    />
  );
}
