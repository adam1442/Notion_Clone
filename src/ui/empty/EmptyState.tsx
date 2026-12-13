import { useId, type ReactNode } from 'react';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Button } from '../Button';
import styles from './EmptyState.module.css';

export const EMPTY_KINDS = ['pages', 'favorites', 'trash', 'search', 'database', 'import'] as const;
export type EmptyKind = (typeof EMPTY_KINDS)[number];

/**
 * Six minimal compositions built from glass-like shapes: soft gradient plates with a rim light and
 * one accent form. They are decorative (aria-hidden); the title, sentence and action carry the meaning.
 */
function Art({ kind }: { kind: EmptyKind }) {
  const uid = useId().replace(/:/g, '');
  const plate = `plate-${uid}`;
  const tint = `tint-${uid}`;
  const rim = `rim-${uid}`;
  const shapes: Record<EmptyKind, ReactNode> = {
    pages: (
      <>
        <rect
          x="46"
          y="22"
          width="68"
          height="76"
          rx="14"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
          transform="rotate(-8 80 60)"
        />
        <rect
          x="42"
          y="18"
          width="68"
          height="76"
          rx="14"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <rect x="54" y="34" width="30" height="6" rx="3" fill={`url(#${tint})`} />
        <rect x="54" y="48" width="44" height="4" rx="2" className={styles['line']} />
        <rect x="54" y="58" width="38" height="4" rx="2" className={styles['line']} />
        <rect x="54" y="68" width="26" height="4" rx="2" className={styles['line']} />
      </>
    ),
    favorites: (
      <>
        <rect
          x="36"
          y="22"
          width="88"
          height="76"
          rx="20"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <path
          d="M80 38l6.2 12.6 13.9 2-10 9.8 2.4 13.8L80 69.6 67.5 76.2l2.4-13.8-10-9.8 13.9-2z"
          fill={`url(#${tint})`}
        />
      </>
    ),
    trash: (
      <>
        <rect
          x="48"
          y="40"
          width="64"
          height="58"
          rx="14"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <rect x="42" y="28" width="76" height="12" rx="6" fill={`url(#${tint})`} />
        <rect
          x="70"
          y="20"
          width="20"
          height="8"
          rx="4"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <rect x="64" y="54" width="4" height="30" rx="2" className={styles['line']} />
        <rect x="78" y="54" width="4" height="30" rx="2" className={styles['line']} />
        <rect x="92" y="54" width="4" height="30" rx="2" className={styles['line']} />
      </>
    ),
    search: (
      <>
        <circle
          cx="74"
          cy="54"
          r="30"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
          strokeWidth="1.5"
        />
        <circle cx="74" cy="54" r="19" fill="none" stroke={`url(#${tint})`} strokeWidth="6" />
        <rect
          x="94"
          y="78"
          width="30"
          height="10"
          rx="5"
          fill={`url(#${tint})`}
          transform="rotate(45 94 78)"
        />
      </>
    ),
    database: (
      <>
        <rect
          x="32"
          y="24"
          width="96"
          height="72"
          rx="16"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <rect x="32" y="24" width="96" height="20" rx="16" fill={`url(#${tint})`} />
        <rect x="32" y="36" width="96" height="8" fill={`url(#${tint})`} />
        <rect x="42" y="54" width="28" height="6" rx="3" className={styles['line']} />
        <rect x="80" y="54" width="38" height="6" rx="3" className={styles['line']} />
        <rect x="42" y="70" width="38" height="6" rx="3" className={styles['line']} />
        <rect x="90" y="70" width="28" height="6" rx="3" className={styles['line']} />
      </>
    ),
    import: (
      <>
        <path
          d="M38 62h84l-8 30a8 8 0 0 1-8 6H54a8 8 0 0 1-8-6z"
          fill={`url(#${plate})`}
          stroke={`url(#${rim})`}
        />
        <rect x="66" y="22" width="28" height="36" rx="8" fill={`url(#${tint})`} />
        <path
          d="M80 62V44m0 18l-7-7m7 7l7-7"
          fill="none"
          stroke="var(--text-on-accent)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="translate(0 -4)"
        />
      </>
    ),
  };
  return (
    <svg className={styles['art']} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={plate} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--glass-fill-selected)" />
          <stop offset="1" stopColor="var(--glass-fill-hover)" />
        </linearGradient>
        <linearGradient id={tint} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent-7)" />
          <stop offset="1" stopColor="var(--accent-9)" />
        </linearGradient>
        <linearGradient id={rim} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--glass-rim-top)" />
          <stop offset="1" stopColor="var(--glass-hairline)" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="108" rx="44" ry="6" className={styles['ground']} />
      {shapes[kind]}
    </svg>
  );
}

export interface EmptyStateProps {
  kind: EmptyKind;
  /** The single primary action. */
  onAction: () => void;
}

export function EmptyState({ kind, onAction }: EmptyStateProps) {
  const t = useT();
  const key = (part: 'title' | 'body' | 'action'): MessageKey => `empty.${kind}.${part}`;
  return (
    <div className={styles['root']} data-empty={kind}>
      <Art kind={kind} />
      <h2 className={styles['title']}>{t(key('title'))}</h2>
      <p className={styles['body']}>{t(key('body'))}</p>
      <Button variant="primary" onClick={onAction}>
        {t(key('action'))}
      </Button>
    </div>
  );
}
