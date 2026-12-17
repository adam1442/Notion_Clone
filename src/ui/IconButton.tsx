import type { ButtonHTMLAttributes } from 'react';
import { UiIcon, type UiIconName } from './icons/UiIcon';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  icon: UiIconName;
  /** Tooltip text and accessible name. */
  title: string;
  shortcut?: string;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  iconSize?: number;
  filled?: boolean;
  tooltipSide?: 'bottom' | 'right' | 'left' | 'top';
}

export function IconButton({
  icon, title, shortcut, active, size = 'md', iconSize, filled, tooltipSide, className, type = 'button', ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={title}
      aria-pressed={active}
      data-tooltip={title}
      data-tooltip-shortcut={shortcut}
      data-tooltip-side={tooltipSide}
      data-active={active ? 'true' : undefined}
      className={`ibtn ibtn-${size}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      <UiIcon name={icon} size={iconSize ?? (size === 'lg' ? 20 : 16)} filled={filled} strokeWidth={size === 'lg' ? 1.5 : 1.6} />
    </button>
  );
}
