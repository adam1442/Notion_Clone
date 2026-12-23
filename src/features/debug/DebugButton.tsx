import type { ButtonHTMLAttributes } from 'react';
import { UiIcon, type UiIconName } from '@/ui/icons/UiIcon';

export interface DebugButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  icon: UiIconName;
  title: string;
  /** Optional visible text next to the icon. */
  label?: string;
}

/** Debugger button: JetBrains-style icon (+ optional text). Disabled buttons are dimmed by `debug.css`. */
export function DebugButton({ icon, title, label, className, type = 'button', ...rest }: DebugButtonProps) {
  return (
    <button type={type} title={title} aria-label={title} className={`dbg-btn${label ? ' dbg-btn-text' : ''}${className ? ` ${className}` : ''}`} {...rest}>
      <UiIcon name={icon} size={16} />
      {label && <span>{label}</span>}
    </button>
  );
}
