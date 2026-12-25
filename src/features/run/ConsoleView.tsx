import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { useVirtualWindow } from '@/ui/useVirtualWindow';
import type { LineRing } from '../dotnet/taskRunner';
import { parseAnsi, type AnsiSpan } from './ansi';
import { findLinks, type LogLink } from './logLinks';
import { openLogLink } from './openLink';
import '../dotnet/tools.css';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';

const ROW = 18;
const WRAP_MAX_LINES = 1000;

const color = (c: number | string | undefined): string | undefined => (c === undefined ? undefined : typeof c === 'number' ? `var(--kc-ansi-${c})` : c);

function spanStyle(s: AnsiSpan): CSSProperties | undefined {
  if (s.fg === undefined && s.bg === undefined && !s.bold && !s.underline && !s.italic && !s.dim && !s.inverse) return undefined;
  const fg = s.inverse ? (color(s.bg) ?? 'var(--bg-tool)') : color(s.fg);
  const bg = s.inverse ? (color(s.fg) ?? 'var(--text)') : color(s.bg);
  return { color: fg, background: bg, fontWeight: s.bold ? 700 : undefined, textDecoration: s.underline ? 'underline' : undefined, fontStyle: s.italic ? 'italic' : undefined, opacity: s.dim ? 0.7 : undefined };
}

/** Splits styled spans at link boundaries. */
function render(line: string, cwd: string | undefined, onLink: (l: LogLink) => void): ReactNode {
  const spans = parseAnsi(line);
  const text = spans.length === 1 ? spans[0].text : spans.map((s) => s.text).join('');
  const links = /[\\/:(]|https?|file:/.test(text) ? findLinks(text) : [];
  if (!links.length) {
    return spans.map((s, i) => <span key={i} style={spanStyle(s)}>{s.text}</span>);
  }
  const out: ReactNode[] = [];
  let pos = 0;
  let li = 0;
  let key = 0;
  for (const s of spans) {
    const end = pos + s.text.length;
    let cur = pos;
    while (cur < end) {
      const link = links[li];
      if (link && link.start < end && link.end > cur) {
        if (link.start > cur) out.push(<span key={key++} style={spanStyle(s)}>{s.text.slice(cur - pos, link.start - pos)}</span>);
        const a = Math.max(cur, link.start);
        const b = Math.min(end, link.end);
        out.push(
          <a key={key++} className="kc-link" style={spanStyle(s)} data-tooltip={link.kind === 'url' ? link.url : `${link.path}${link.line ? `:${link.line}` : ''}`} onClick={(e) => { e.preventDefault(); onLink(link); }}>
            {s.text.slice(a - pos, b - pos)}
          </a>,
        );
        cur = b;
        if (b >= link.end) li++;
      } else {
        out.push(<span key={key++} style={spanStyle(s)}>{s.text.slice(cur - pos)}</span>);
        cur = end;
      }
    }
    pos = end;
  }
  return out;
}

const Line = memo(function Line({ text, top, cwd, sev, onLink }: { text: string; top?: number; cwd?: string; sev?: string; onLink: (l: LogLink) => void }) {
  return (
    <div className="kc-line" data-sev={sev} style={top === undefined ? undefined : { top }}>
      {text === '' ? ' ' : render(text, cwd, onLink)}
    </div>
  );
});

export interface ConsoleViewProps {
  source: LineRing;
  /** Any value that changes when `source` changed (the ring is mutable). */
  version: number;
  filter?: string;
  wrap?: boolean;
  follow: boolean;
  onFollowChange(f: boolean): void;
  cwd?: string;
  /** Optional per-line severity tint (e.g. build errors). */
  severity?(line: string): string | undefined;
  /** Lines to show after the buffered ones (e.g. exit footer is rendered elsewhere). */
  emptyText?: string;
}

/**
 * Virtualized log view (fixed 18 px rows, only visible rows are mounted) with ANSI SGR colours and clickable links.
 * A DOM per line is never created for the whole buffer: 20 000 lines cost the same as 50.
 * Soft-wrap mode cannot be windowed with fixed heights, so it shows the newest 1 000 matching lines.
 */
export function ConsoleView({ source, version, filter, wrap, follow, onFollowChange, cwd, severity, emptyText }: ConsoleViewProps) {
  const onMenu = (e: React.MouseEvent): void => {
    const picked = (e.currentTarget.ownerDocument.defaultView ?? window).getSelection()?.toString() ?? '';
    showContextMenu(e, [
      { id: 'copy', label: '&Copy', icon: 'copy', shortcut: 'Ctrl+C', disabled: !picked, run: () => void writeClipboard(picked) },
      { id: 'all', label: 'Copy &All Output', run: () => void writeClipboard(Array.from({ length: source.length }, (_, i) => source.at(i)).join('\n')) },
      menuSeparator('s1'),
      { id: 'follow', label: 'Scroll to &End', checked: follow, run: () => onFollowChange(!follow) },
    ]);
  };
  const needle = filter?.trim().toLowerCase();
  const indices = useMemo<number[] | null>(() => {
    if (!needle) return null;
    const out: number[] = [];
    for (let i = 0; i < source.length; i++) if (source.at(i).toLowerCase().includes(needle)) out.push(i);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle, version, source]);
  const count = indices ? indices.length : source.length;
  const win = useVirtualWindow(count, ROW, 10);
  const lastCount = useRef(0);
  const onLink = useCallback((l: LogLink) => void openLogLink(l, cwd), [cwd]);
  const lineAt = (i: number): string => source.at(indices ? indices[i] : i);

  useLayoutEffect(() => {
    const el = win.ref.current;
    if (el && follow && count !== lastCount.current) el.scrollTop = el.scrollHeight;
    lastCount.current = count;
  }, [count, follow, version, wrap, win.ref]);

  useEffect(() => {
    const el = win.ref.current;
    if (!el) return;
    const h = (): void => {
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < ROW * 2;
      if (atBottom !== follow) onFollowChange(atBottom);
    };
    el.addEventListener('scroll', h, { passive: true });
    return () => el.removeEventListener('scroll', h);
  }, [follow, onFollowChange, win.ref]);

  const notice = source.dropped > 0 ? `${source.dropped} earlier line(s) were dropped (buffer limit ${source.max}).` : undefined;
  const head = notice ? <div className="kc-notice">{notice}</div> : null;

  if (count === 0) {
    return (
      <>
        {head}
        <div className="kc-console" ref={win.ref} onScroll={win.onScroll} onContextMenu={onMenu}>
          <div className="kc-empty" style={{ height: '100%' }}>{emptyText ?? (needle ? 'No lines match the filter.' : 'No output yet.')}</div>
        </div>
      </>
    );
  }

  if (wrap) {
    const from = Math.max(0, count - WRAP_MAX_LINES);
    const rows: ReactNode[] = [];
    for (let i = from; i < count; i++) {
      const t = lineAt(i);
      rows.push(<Line key={i} text={t} cwd={cwd} sev={severity?.(t)} onLink={onLink} />);
    }
    return (
      <>
        {head}
        {from > 0 && <div className="kc-notice">Soft-wrap shows the newest {WRAP_MAX_LINES} lines; turn it off to scroll the whole buffer.</div>}
        <div className="kc-console" data-wrap="true" ref={win.ref} onScroll={win.onScroll} onContextMenu={onMenu}>{rows}</div>
      </>
    );
  }

  const rows: ReactNode[] = [];
  let maxLen = 0;
  for (let i = win.start; i < win.end; i++) {
    const t = lineAt(i);
    if (t.length > maxLen) maxLen = t.length;
    rows.push(<Line key={i} text={t} top={i * ROW} cwd={cwd} sev={severity?.(t)} onLink={onLink} />);
  }
  return (
    <>
      {head}
      <div className="kc-console" ref={win.ref} onScroll={win.onScroll} onContextMenu={onMenu} role="log" aria-label="Console output">
        <div className="kc-console-inner" style={{ height: win.totalHeight, minWidth: `${Math.min(maxLen, 2000) + 4}ch` }}>{rows}</div>
      </div>
    </>
  );
}
