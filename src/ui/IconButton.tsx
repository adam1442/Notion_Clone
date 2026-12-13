import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import styles from './IconButton.module.css';
import { cx } from './cx';
import { Kbd } from './Kbd';
import { Tooltip } from './Tooltip';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label'
> {
  /** Required accessible name (rule 6). Also used as the tooltip text. */
  label: string;
  /** Optional shortcut hint shown in the tooltip. */
  shortcut?: string;
  tooltip?: boolean;
  size?: 'sm' | 'md';
  pressed?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    shortcut,
    tooltip = true,
    size = 'md',
    pressed,
    className,
    type = 'button',
    children,
    ...rest
  },
  ref,
) {
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      className={cx(styles['iconButton'], styles[size], className)}
      {...rest}
    >
      {children}
    </button>
  );
  if (!tooltip) return button;
  return (
    <Tooltip
      content={
        <>
          {label}
          {shortcut ? <Kbd>{shortcut}</Kbd> : null}
        </>
      }
    >
      {button}
    </Tooltip>
  );
});
