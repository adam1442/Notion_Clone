import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { parseAnsi, type AnsiSpan } from '@/features/run/ansi';
import { getEfLog, useEf } from './service';

const MAX_SHOWN = 1500;
const color = (c: number | string | undefined): string | undefined => (c === undefined ? undefined : typeof c === 'number' ? `var(--kc-ansi-${c})` : c);
const style = (s: AnsiSpan): CSSProperties | undefined => (s.fg === undefined && !s.bold && !s.dim ? undefined : { color: color(s.fg), fontWeight: s.bold ? 600 : undefined, opacity: s.dim ? 0.7 : undefined });
const tone = (line: string): string | undefined => (/^\s*(fail|error)\b|error CS\d+|Build FAILED/i.test(line) ? 'var(--error, #d9534f)' : /^\s*warn\b|warning CS\d+/i.test(line) ? 'var(--warning, #d9a400)' : line.startsWith('>') || line.startsWith('──') ? 'var(--accent)' : undefined);

/** ANSI-aware, bounded log view (newest 1500 lines of the ring buffer; auto-scroll unless the user scrolled up). */
export default function EfLog() {
  useEf((s) => s.logVersion);
  const ref = useRef<HTMLPreElement>(null);
  const stick = useRef(true);
  const ring = getEfLog();
  const from = Math.max(0, ring.length - MAX_SHOWN);
  useEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight; });
  const rows: ReactElement[] = [];
  for (let i = from; i < ring.length; i++) {
    const line = ring.at(i);
    const base = tone(line);
    rows.push(<div key={i} dir="auto" style={base ? { color: base } : undefined}>{parseAnsi(line).map((sp, j) => <span key={j} style={style(sp)}>{sp.text}</span>)}</div>);
  }
  return (
    <pre ref={ref} className="ef-log" aria-label="Entity Framework log" onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}>
      {rows.length ? rows : 'The output of dotnet ef commands appears here.'}
    </pre>
  );
}
