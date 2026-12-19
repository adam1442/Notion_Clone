import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { isMissing, type Row } from './useResxGroup';

export const ROW_H = 30;
const OVERSCAN = 8;

export interface GridProps {
  rows: readonly Row[];
  cultures: readonly string[];
  selected: ReadonlySet<string>;
  /** Row name to scroll into view (once per change of `revealKey`). */
  reveal?: string;
  revealKey?: number;
  onSelect(name: string, e: MouseEvent): void;
  onValue(culture: string, name: string, value: string): void;
  onComment(name: string, value: string): void;
  onRowMenu(e: MouseEvent, row: Row, culture?: string): void;
}

const Cell = memo(function Cell({ value, readOnly, missing, onCommit, onMenu, label }: { value: string; readOnly?: boolean; missing?: boolean; onCommit(v: string): void; onMenu(e: MouseEvent): void; label: string }) {
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
    if (e.key === 'Escape') { e.currentTarget.value = value; e.currentTarget.blur(); }
    e.stopPropagation();
  };
  return (
    <div className={`rx-cell${missing ? ' missing' : ''}${readOnly ? ' ro' : ''}`} onContextMenu={onMenu}>
      <textarea
        key={value}
        dir="auto"
        spellCheck={false}
        rows={1}
        defaultValue={value}
        readOnly={readOnly}
        aria-label={label}
        onKeyDown={onKey}
        onBlur={(e) => { if (!readOnly && e.currentTarget.value !== value) onCommit(e.currentTarget.value); }}
      />
    </div>
  );
});

const GridRow = memo(function GridRow({ row, index, cultures, selected, top, p }: { row: Row; index: number; cultures: readonly string[]; selected: boolean; top: number; p: GridProps }) {
  return (
    <div className={`rx-row${selected ? ' sel' : ''}`} style={{ top }} data-name={row.name}>
      <div className="rx-idx" onClick={(e) => p.onSelect(row.name, e)} onContextMenu={(e) => { if (!selected) p.onSelect(row.name, e); p.onRowMenu(e, row); }} title="Click to select (Ctrl/Shift for several)">{index + 1}</div>
      <div className={`rx-name${row.orphan ? ' orphan' : ''}`} onContextMenu={(e) => p.onRowMenu(e, row)} title={row.orphan ? 'Only in a culture file (no neutral entry)' : row.name}>
        <span dir="auto">{row.name}</span>
        {row.readOnly && <em className="rx-type">{row.typeLabel || 'non-string'}</em>}
      </div>
      {cultures.map((c) => (
        <Cell
          key={c}
          value={row.readOnly ? `(${row.typeLabel || 'non-string resource'})` : row.values[c] ?? ''}
          readOnly={row.readOnly}
          missing={isMissing(row, c)}
          label={`${row.name} ${c || 'neutral'}`}
          onCommit={(v) => p.onValue(c, row.name, v)}
          onMenu={(e) => p.onRowMenu(e, row, c)}
        />
      ))}
      <Cell value={row.comment} readOnly={row.readOnly || row.orphan} label={`${row.name} comment`} onCommit={(v) => p.onComment(row.name, v)} onMenu={(e) => p.onRowMenu(e, row)} />
    </div>
  );
});

/** Windowed grid: only the visible rows (+ overscan) are in the DOM, so a 10 000-entry resx costs the same as a 50-entry one. */
export function ResxGrid(p: GridProps) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, h: 600 });
  const raf = useRef(0);
  const cols = `44px 230px ${p.cultures.map(() => 'minmax(240px,1fr)').join(' ')} minmax(180px,.6fr)`;
  const minW = 44 + 230 + p.cultures.length * 240 + 180;

  const measure = useCallback(() => {
    const el = box.current;
    if (el) setView({ top: el.scrollTop, h: el.clientHeight });
  }, []);
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    if (!p.reveal || !box.current) return;
    const i = p.rows.findIndex((r) => r.name === p.reveal);
    if (i >= 0) box.current.scrollTop = Math.max(0, i * ROW_H - 2 * ROW_H);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.revealKey]);

  const first = Math.max(0, Math.floor(view.top / ROW_H) - OVERSCAN);
  const last = Math.min(p.rows.length, Math.ceil((view.top + view.h) / ROW_H) + OVERSCAN);
  const out = [];
  for (let i = first; i < last; i++) out.push(<GridRow key={p.rows[i].name} row={p.rows[i]} index={i} cultures={p.cultures} selected={p.selected.has(p.rows[i].name)} top={i * ROW_H} p={p} />);

  return (
    <div ref={box} className="rx-scroll" onScroll={() => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(measure); }}>
      <div className="rx-inner" style={{ minWidth: minW, ['--rx-cols' as string]: cols }}>
        <div className="rx-head">
          <div>#</div><div>Name</div>
          {p.cultures.map((c) => <div key={c}>{c ? `Value · ${c}` : 'Value · neutral'}</div>)}
          <div>Comment</div>
        </div>
        <div className="rx-body" style={{ height: p.rows.length * ROW_H }}>{out}</div>
        {p.rows.length === 0 && <div className="rx-empty">No entries match.</div>}
      </div>
    </div>
  );
}
