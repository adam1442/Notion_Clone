import { useId } from 'react';
import styles from './Logo.module.css';

export interface LogoMarkProps {
  size?: number;
  /** `color` uses the accent; `mono` paints with currentColor (menus, print, tray). */
  variant?: 'color' | 'mono';
}

/**
 * The Daftar mark: a bound notebook (spine + page). One bold idea, legible at 16px, and mirrored in
 * RTL so the spine sits where a Persian notebook's spine really is. Decorative: callers label the
 * surrounding control, so the mark itself is aria-hidden.
 */
export function LogoMark({ size = 24, variant = 'color' }: LogoMarkProps) {
  const uid = useId().replace(/:/g, '');
  const page = variant === 'mono' ? 'currentColor' : `url(#page-${uid})`;
  const spine = variant === 'mono' ? 'currentColor' : 'var(--accent-9)';
  return (
    <svg
      className={styles['mark']}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      {variant === 'color' ? (
        <defs>
          <linearGradient id={`page-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent-7)" />
            <stop offset="1" stopColor="var(--accent-8)" />
          </linearGradient>
        </defs>
      ) : null}
      <path d="M20 6H18A10 10 0 0 0 8 16V48A10 10 0 0 0 18 58H20Z" fill={spine} />
      <path
        fillRule="evenodd"
        fill={page}
        d="M25 6H42A14 14 0 0 1 56 20V44A14 14 0 0 1 42 58H25ZM33 24h16a2 2 0 0 1 0 4H33a2 2 0 0 1 0-4ZM33 34h10a2 2 0 0 1 0 4H33a2 2 0 0 1 0-4Z"
      />
    </svg>
  );
}
