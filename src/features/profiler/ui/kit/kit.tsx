import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

/** Design primitives of the profiler (all CSS classes are prefixed `kp-`, colours come from `--prof-*`). */

// ---------- icons ----------
const PATHS = {
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', live: 'M3 12h4l3-8 4 16 3-8h4', cpu: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  memory: 'M3 8h18v8H3zM7 8v8M12 8v8M17 8v8', gc: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5', events: 'M13 3L5 14h6l-1 7 8-11h-6z', threads: 'M4 6h16M4 12h10M4 18h13',
  freezes: 'M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9', insights: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  sessions: 'M12 7v5l3 2M21 12a9 9 0 1 1-3-6.7M21 4v5h-5', snapshot: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 4l9 16H3zM12 10v4M12 17v.5', cross: 'M6 6l12 12M18 6L6 18', info: 'M12 8v.5M12 11v6M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  chevron: 'M9 6l6 6-6 6', panel: 'M4 5h16v14H4zM14 5v14', pause: 'M8 5v14M16 5v14', play: 'M7 4l13 8-13 8z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', record: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', stop: 'M7 7h10v10H7z',
  folder: 'M3 6h6l2 2h10v11H3z', help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.5',
} as const;
export type KpIconName = keyof typeof PATHS;

export function KpIcon({ name, size = 16 }: { name: KpIconName; size?: number }) {
  return (
    <svg className="kp-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------- tones ----------
export type KpTone = 'ok' | 'warn' | 'bad' | 'idle';
const TONE_ICON: Record<KpTone, KpIconName | null> = { ok: 'check', warn: 'warn', bad: 'cross', idle: null };
const TONE_WORD: Record<KpTone, string> = { ok: 'Healthy', warn: 'Worth a look', bad: 'Problem', idle: '' };

/** Colour is never the only signal: every tone has its own shape (✓ circle, ! triangle, ✕ diamond). */
export function StatusDot({ tone }: { tone: KpTone }) {
  const icon = TONE_ICON[tone];
  return (
    <span className="kp-dot" data-tone={tone} role="img" aria-label={TONE_WORD[tone] || undefined} aria-hidden={tone === 'idle' || undefined}>
      {icon && <KpIcon name={icon} size={10} />}
    </span>
  );
}

// ---------- Badge ----------
export type BadgeKind = 'suspected' | 'estimated' | 'ok' | 'warning' | 'critical' | 'info';
const BADGE_TEXT: Record<BadgeKind, string> = { suspected: 'Suspected', estimated: 'Estimated', ok: 'OK', warning: 'Warning', critical: 'Critical', info: '' };
const BADGE_TONE: Record<BadgeKind, string> = { suspected: 'warn', estimated: 'idle', ok: 'ok', warning: 'warn', critical: 'bad', info: 'idle' };
export function Badge({ kind, children, title }: { kind: BadgeKind; children?: ReactNode; title?: string }) {
  return <span className="kp-badge" data-tone={BADGE_TONE[kind]} data-kind={kind} title={title}>{children ?? BADGE_TEXT[kind]}</span>;
}

// ---------- Kbd / Stat / SectionCard / InlineAlert / EmptyState / Skeleton ----------
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kp-kbd">{children}</kbd>;

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="kp-stat">
      <dt className="kp-stat-label">{label}</dt>
      <dd className="kp-stat-value" title={hint}>{value}</dd>
    </div>
  );
}

export function SectionCard({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  const h = useId();
  return (
    <section className={`kp-card${className ? ` ${className}` : ''}`} aria-labelledby={title ? h : undefined} id={id}>
      {(title || actions) && (
        <header className="kp-card-head">
          {title && <h3 className="kp-card-title" id={h}>{title}</h3>}
          {actions && <div className="kp-card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function InlineAlert({ tone = 'warn', title, children, actions, live }: { tone?: 'ok' | 'warn' | 'bad' | 'info'; title?: ReactNode; children?: ReactNode; actions?: ReactNode; live?: boolean }) {
  const t: KpTone = tone === 'info' ? 'idle' : tone;
  return (
    <div className="kp-alert" data-tone={tone} role={live || tone === 'bad' ? 'alert' : 'status'}>
      <span className="kp-alert-ico"><KpIcon name={tone === 'ok' ? 'check' : tone === 'bad' ? 'cross' : tone === 'warn' ? 'warn' : 'info'} size={16} /></span>
      <div className="kp-alert-body">
        {title && <strong className="kp-alert-title">{title}</strong>}
        {children && <div className="kp-alert-text">{children}</div>}
        {actions && <div className="kp-alert-actions">{actions}</div>}
      </div>
      <span hidden data-tone={t} />
    </div>
  );
}

export function EmptyState({ icon = 'info', title, text, action }: { icon?: KpIconName; title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="kp-empty">
      <span className="kp-empty-ico"><KpIcon name={icon} size={28} /></span>
      <h3 className="kp-empty-title">{title}</h3>
      {text && <p className="kp-empty-text">{text}</p>}
      {action && <div className="kp-empty-action">{action}</div>}
    </div>
  );
}

/** Placeholder rows. Shown after 150 ms by the caller (UX_SPEC ▸ loading). */
export function Skeleton({ rows = 3, height = 14 }: { rows?: number; height?: number }) {
  return (
    <div className="kp-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => <span key={i} className="kp-skel-row" style={{ height, width: `${92 - ((i * 17) % 40)}%` }} />)}
    </div>
  );
}

/** Renders children only after `delayMs` (so fast answers never flash a skeleton). */
export function Delayed({ delayMs = 150, children }: { delayMs?: number; children: ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), delayMs); return () => clearTimeout(t); }, [delayMs]);
  return on ? <>{children}</> : null;
}

// ---------- Segmented ----------
export interface SegmentedOption<T extends string> { value: T; label: ReactNode; title?: string; disabled?: boolean }
/** A radio group drawn as a toggle strip. Arrow keys move the selection (roving tabindex). */
export function Segmented<T extends string>({ value, options, onChange, label, size = 'md' }: { value: T; options: readonly SegmentedOption<T>[]; onChange(v: T): void; label: string; size?: 'sm' | 'md' }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent, i: number): void => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let step = 1; step <= options.length; step++) {
      const j = (i + dir * step + options.length * step) % options.length;
      if (!options[j]!.disabled) { onChange(options[j]!.value); refs.current[j]?.focus(); return; }
    }
  };
  return (
    <div className="kp-seg" role="radiogroup" aria-label={label} data-size={size}>
      {options.map((o, i) => (
        <button
          key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1}
          disabled={o.disabled} title={o.title} className="kp-seg-btn" onClick={() => onChange(o.value)} onKeyDown={(e) => move(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- ScoreRing ----------
export const scoreTone = (score: number | null): KpTone => (score === null ? 'idle' : score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad');

export function ScoreRing({ score, label, size = 96 }: { score: number | null; label: string; size?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(score);
  const frac = score === null ? 0 : Math.max(0, Math.min(1, score / 100));
  return (
    <div className="kp-ring" data-tone={tone} style={{ width: size, height: size }} role="img" aria-label={score === null ? label : `Health ${score} out of 100. ${label}`}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle className="kp-ring-track" cx="50" cy="50" r={r} fill="none" strokeWidth="8" />
        {frac > 0 && <circle className="kp-ring-bar" cx="50" cy="50" r={r} fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 50 50)" />}
      </svg>
      <span className="kp-ring-num">{score === null ? '–' : <CountUp value={score} />}</span>
    </div>
  );
}

// ---------- CountUp ----------
export const motionAllowed = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !['reduced', 'none'].includes(document.documentElement.dataset.animations ?? '');

/** Counts from 0 to `value` in 400 ms; shows the final value at once when motion is reduced. */
export function CountUp({ value, ms = 400 }: { value: number; ms?: number }) {
  const [shown, setShown] = useState(() => (motionAllowed() ? 0 : value));
  useEffect(() => {
    if (!motionAllowed()) { setShown(value); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number): void => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      setShown(Math.round(value * k));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return <>{shown}</>;
}

// ---------- ExplainPopover ----------
export function ExplainPopover({ text, onLearnMore, label = 'What is this?' }: { text: string; onLearnMore?: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent): void => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);
  return (
    <span className="kp-explain" ref={root} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" className="kp-explain-btn" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
        <KpIcon name="help" size={14} />
      </button>
      {open && (
        <span className="kp-pop" role="dialog" id={id} aria-label={label}>
          <span className="kp-pop-text">{text}</span>
          {onLearnMore && <button type="button" className="kp-link" onClick={() => { setOpen(false); onLearnMore(); }}>Learn more</button>}
        </span>
      )}
    </span>
  );
}

// ---------- MetricCard ----------
export interface MetricCardProps {
  label: string;
  value: string;
  tone?: KpTone;
  /** "+12 MB" style change since the start. */
  delta?: string;
  /** A Sparkline (or anything small). */
  spark?: ReactNode;
  help?: string;
  note?: string;
  onLearnMore?(): void;
  onClick?(): void;
  /** Text that explains the card to screen readers. */
  summary?: string;
}

export function MetricCard({ label, value, tone = 'idle', delta, spark, help, note, onLearnMore, onClick, summary }: MetricCardProps) {
  const body = (
    <>
      <span className="kp-mc-head"><StatusDot tone={tone} /><span className="kp-mc-label">{label}</span></span>
      <span className="kp-mc-value" aria-label={summary}>{value}{delta && <span className="kp-mc-delta">{delta}</span>}</span>
      {spark && <span className="kp-mc-spark">{spark}</span>}
      {note && <span className="kp-mc-note" data-tone={tone}>{note}</span>}
    </>
  );
  return (
    <div className="kp-mc" data-tone={tone}>
      {onClick ? <button type="button" className="kp-mc-body kp-mc-btn" onClick={onClick}>{body}</button> : <div className="kp-mc-body">{body}</div>}
      {help && <span className="kp-mc-help"><ExplainPopover text={help} onLearnMore={onLearnMore} /></span>}
    </div>
  );
}
