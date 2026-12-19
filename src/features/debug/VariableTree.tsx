import { useEffect, useRef, useState, type KeyboardEvent as RKeyEvent, type ReactNode } from 'react';
import { writeClipboard } from '@/ui/clipboard';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { useSetting } from '@/features/settings/api';
import { DebugSession } from './session';
import { useDebug } from './state';
import { displayValue } from './format';
import { useDebugUi } from './uiStore';
import { useWatches } from './watches';
import { copyAsJson } from './exporters';

export const DRAG_TYPE = 'application/x-kekenik-watch';
export interface VarRowProps {
  name: string; value: string; type?: string; reference: number; evaluateName?: string;
  depth?: number; parentRef?: number; error?: string; loading?: boolean; defaultOpen?: boolean;
  nameNode?: ReactNode; actions?: ReactNode; menu?: MenuItem[];
}
const PAGE = 100;

/** One lazily expanding row; shared by Variables, Watches, data tips, Evaluate dialog and the Debug Console. */
export function VarRow(p: VarRowProps) {
  const depth = p.depth ?? 0;
  const [open, setOpen] = useState(!!p.defaultOpen); const [limit, setLimit] = useState(PAGE);
  const children = useDebug((s) => s.variables[p.reference]);
  const canSet = useDebug((s) => s.capabilities.supportsSetVariable === true);
  const showTypes = useSetting<boolean>('debug.showTypes'); useSetting<string>('debug.numberFormat'); // re-render when the format changes
  const highlight = useDebugUi((s) => s.highlight);
  const el = useRef<HTMLDivElement>(null);
  const expr = p.evaluateName || p.name;
  const flash = depth === 0 && !!highlight && highlight === p.name;
  useEffect(() => { if (open && p.reference && !children) void DebugSession.variables(p.reference); }, [open, p.reference, children]);
  useEffect(() => {
    if (!flash) return;
    el.current?.scrollIntoView({ block: 'nearest' });
    const t = setTimeout(() => useDebugUi.getState().flash(undefined), 1800);
    return () => clearTimeout(t);
  }, [flash]);
  const onKey = (e: RKeyEvent): void => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight' && p.reference) { e.preventDefault(); setOpen(true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setOpen(false); }
    else if ((e.key === 'Enter' || e.key === ' ') && p.reference) { e.preventDefault(); setOpen(!open); }
  };
  const items = (): MenuItem[] => [
    { id: 'copy-value', label: 'Copy Value', run: () => void writeClipboard(p.value) },
    { id: 'copy-expr', label: 'Copy Expression', run: () => void writeClipboard(expr) },
    { id: 'copy-json', label: 'Copy as JSON (best-effort)', disabled: !p.reference && !p.value, run: () => void copyAsJson(p.value, p.reference) },
    { id: 'add-watch', label: 'Add to Watches', run: () => useWatches.getState().add(expr) },
    ...(canSet && p.parentRef ? [{ id: 'set', label: 'Set Value…', run: () => { const v = window.prompt(`Set ${p.name}`, p.value); if (v !== null) void DebugSession.setVariable(p.parentRef!, p.name, v); } }] : []),
    ...(p.menu ?? []),
  ];
  return (
    <div>
      <div ref={el} className={`debug-value${flash ? ' flash' : ''}`} style={{ paddingLeft: depth * 14 }} tabIndex={-1} data-vr="" onKeyDown={onKey} draggable
        onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, expr); e.dataTransfer.setData('text/plain', expr); e.dataTransfer.effectAllowed = 'copy'; }}
        title={p.error ?? `${p.name} = ${p.value}${p.type ? ` (${p.type})` : ''}`} onContextMenu={(e) => showContextMenu(e, items())}>
        <button className="debug-twisty" disabled={!p.reference} aria-label={open ? 'Collapse' : 'Expand'} onClick={() => setOpen(!open)}>{p.reference ? open ? '▾' : '▸' : '·'}</button>
        {p.nameNode ?? <span className="debug-name">{p.name}</span>}
        {p.error ? <span className="debug-err"> {p.error}</span>
          : p.loading ? <span className="debug-dim"> …</span>
          : p.value !== '' || p.type ? <><span className="debug-eq"> = </span><span className="debug-val" dir="auto">{displayValue(p.value, p.type)}</span>{showTypes && p.type && <span className="debug-type"> {p.type}</span>}</> : null}
        {p.actions && <span className="debug-actions">{p.actions}</span>}
      </div>
      {open && children?.slice(0, limit).map((k, i) => <VarRow key={`${k.name}:${i}`} name={k.name} value={k.value} type={k.type} reference={k.variablesReference} evaluateName={k.evaluateName} parentRef={p.reference} depth={depth + 1} />)}
      {open && children && children.length > limit && <button className="debug-row" style={{ paddingLeft: (depth + 1) * 14 }} onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, children.length - limit)} more of {children.length - limit} remaining…</button>}
    </div>
  );
}
