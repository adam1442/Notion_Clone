import { useMemo, useState } from 'react';
import { Dialog } from '@/ui/Dialog';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { writeClipboard } from '@/ui/clipboard';
import { EditorService } from '@/features/editor/service/EditorService';
import { debugPathKey } from './paths';
import { useBreakpoints, type Breakpoint } from './breakpoints';
import { enabledFilters, exceptionFilters } from './bpSync';
import { BpFields, CommitInput } from './BpFields';
import { support, useCurrentCaps } from './state';
import { useDebugUi } from './uiStore';

const base = (p: string): string => p.split(/[\\/]/).pop() ?? p;
const cols = (b: Breakpoint): string => [b.condition && `if ${b.condition}`, b.hitCondition && `hits ${b.hitCondition}`, b.logMessage && `log "${b.logMessage}"`].filter(Boolean).join(' · ');

export default function BreakpointsDialog() {
  const items = useBreakpoints((s) => s.items); const functions = useBreakpoints((s) => s.functions); const exceptions = useBreakpoints((s) => s.exceptions); const muted = useBreakpoints((s) => s.muted);
  const caps = useCurrentCaps(); const store = useBreakpoints.getState();
  const [sel, setSel] = useState<string[]>([]); const [anchor, setAnchor] = useState<string>();
  const groups = useMemo(() => {
    const m = new Map<string, Breakpoint[]>();
    for (const b of [...items].sort((a, c) => a.path.localeCompare(c.path) || a.line - c.line)) { const k = debugPathKey(b.path); m.set(k, [...(m.get(k) ?? []), b]); }
    return [...m.values()];
  }, [items]);
  const filters = exceptionFilters(caps); const effective = enabledFilters(caps); const fnSupport = support(caps, 'supportsFunctionBreakpoints');
  const order = [...groups.flat().map((b) => b.id), ...functions.map((f) => `f:${f.id}`), ...filters.map((f) => `e:${f.filter}`)];
  const pick = (id: string, e: React.MouseEvent): void => {
    if (e.shiftKey && anchor) { const a = order.indexOf(anchor); const b = order.indexOf(id); setSel(order.slice(Math.min(a, b), Math.max(a, b) + 1)); }
    else if (e.ctrlKey || e.metaKey) setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
    else setSel([id]);
    setAnchor(id);
  };
  const close = (): void => useDebugUi.getState().closeBreakpoints();
  const go = (b: Breakpoint): void => { close(); void EditorService.openFile(b.path, { line: b.line }); };
  const removeSelected = (): void => { store.remove(sel.filter((x) => !x.includes(':') || !/^[fe]:/.test(x))); store.removeFunctions(sel.filter((x) => x.startsWith('f:')).map((x) => x.slice(2))); setSel([]); };
  const one = sel.length === 1 ? sel[0] : undefined;
  const lineBp = one ? items.find((b) => b.id === one) : undefined;
  const fnBp = one?.startsWith('f:') ? functions.find((f) => f.id === one.slice(2)) : undefined;
  const exFilter = one?.startsWith('e:') ? filters.find((f) => f.filter === one.slice(2)) : undefined;
  const row = (id: string, content: React.ReactNode, checked: boolean, toggle: (v: boolean) => void, onDouble?: () => void, title?: string, menu?: MenuItem[]) => (
    <div key={id} className={`bp-item${sel.includes(id) ? ' sel' : ''}`} onClick={(e) => pick(id, e)} onDoubleClick={onDouble} title={title} onContextMenu={menu ? (e) => { if (!sel.includes(id)) setSel([id]); showContextMenu(e, menu); } : undefined}>
      <input type="checkbox" checked={checked} aria-label="Enabled" onClick={(e) => e.stopPropagation()} onChange={(e) => toggle(e.target.checked)} />{content}
    </div>
  );
  return (
    <Dialog open title="Breakpoints" onClose={close} width={860} buttons={[{ id: 'close', label: 'Close', primary: true, onClick: close }]}>
      <div className="debug-controls">
        <label><input type="checkbox" checked={muted} onChange={(e) => store.setMuted(e.target.checked)} /> Mute breakpoints</label>
        <button onClick={() => store.setAllEnabled(true)} disabled={!items.length && !functions.length}>Enable all</button>
        <button onClick={() => store.setAllEnabled(false)} disabled={!items.length && !functions.length}>Disable all</button>
        <button onClick={removeSelected} disabled={!sel.some((s) => !s.startsWith('e:'))}>Remove selected</button>
        <button onClick={() => { if (window.confirm(`Remove all ${items.length + functions.length} breakpoints?`)) { store.clear(); setSel([]); } }} disabled={!items.length && !functions.length}>Remove all…</button>
        {fnSupport !== 'no' && <button title={fnSupport === 'unknown' ? 'Support is confirmed when a session starts' : undefined} onClick={() => { const n = window.prompt('Function breakpoint (Namespace.Class.Method):'); if (n?.trim()) store.addFunction(n.trim()); }}>Add function breakpoint…</button>}
      </div>
      <div className="bp-layout">
        <div className="bp-list" role="tree">
          <div className="bp-head">Line breakpoints{muted ? ' (muted)' : ''}</div>
          {groups.length === 0 && <div className="debug-empty">None. Click the editor gutter or press Ctrl+F8.</div>}
          {groups.map((g) => <div key={g[0]!.path}><div className="bp-item" style={{ fontWeight: 600 }} title={g[0]!.path}>{base(g[0]!.path)}</div>
            {g.map((b) => row(b.id, <><span>line {b.line}{b.verified ? '' : ' ○'}</span><span className="bp-cols">{cols(b)}</span></>, b.enabled, (v) => store.update(b.id, { enabled: v, verified: false }), () => go(b), b.message, [
              { id: 'go', label: 'Go to Source', run: () => go(b) },
              { id: 'toggle', label: b.enabled ? 'Disable' : 'Enable', run: () => store.update(b.id, { enabled: !b.enabled, verified: false }) },
              { id: 'copy', label: 'Copy Location', run: () => void writeClipboard(`${b.path}:${b.line}`) },
              { id: 'remove', label: 'Remove', danger: true, run: () => store.remove(sel.includes(b.id) ? sel : [b.id]) },
            ]))}</div>)}
          {fnSupport !== 'no' && <><div className="bp-head">Function breakpoints</div>
            {functions.length === 0 && <div className="debug-empty">None.</div>}
            {functions.map((f) => row(`f:${f.id}`, <><span>{f.name}</span><span className="bp-cols">{[f.condition && `if ${f.condition}`, f.hitCondition && `hits ${f.hitCondition}`, f.message].filter(Boolean).join(' · ')}</span></>, f.enabled, (v) => store.updateFunction(f.id, { enabled: v })))}</>}
          <div className="bp-head">Exception breakpoints</div>
          {filters.length === 0 && <div className="debug-empty">The adapter publishes its exception filters when a session starts (none known yet).</div>}
          {filters.map((f) => row(`e:${f.filter}`, <><span>{f.label}</span><span className="bp-cols">{exceptions.conditions[f.filter] ? `if ${exceptions.conditions[f.filter]}` : f.description ?? ''}</span></>,
            effective.includes(f.filter), (v) => { if (!exceptions.touched) for (const g of filters) store.setException(g.filter, g.filter === f.filter ? v : effective.includes(g.filter)); else store.setException(f.filter, v); }, undefined, f.description))}
        </div>
        <div className="bp-detail">
          {lineBp && <><div className="debug-dim" style={{ marginBottom: 6 }}>{base(lineBp.path)}:{lineBp.line}</div><BpFields bp={lineBp} onChange={(c) => store.update(lineBp.id, { ...c, verified: false })} /></>}
          {fnBp && <><div className="debug-dim" style={{ marginBottom: 6 }}>{fnBp.name}</div><BpFields allowLog={false} bp={fnBp} onChange={(c) => store.updateFunction(fnBp.id, { enabled: c.enabled ?? fnBp.enabled, ...('condition' in c ? { condition: c.condition } : {}), ...('hitCondition' in c ? { hitCondition: c.hitCondition } : {}) })} /></>}
          {exFilter && <div className="bp-fields"><div className="debug-dim">{exFilter.label}</div>
            {caps.supportsExceptionFilterOptions === true ? <label>Condition<CommitInput label="Exception condition" value={exceptions.conditions[exFilter.filter] ?? ''} onCommit={(v) => store.setExceptionCondition(exFilter.filter, v)} placeholder="e.g. exception type or expression (adapter specific)" /></label>
              : <span className="hint">Per-filter conditions are not supported by this adapter.</span>}</div>}
          {!lineBp && !fnBp && !exFilter && <div className="debug-empty">Select a breakpoint to edit its condition, hit count or log message. Double-click a line breakpoint to navigate. Ctrl/Shift-click selects several.</div>}
        </div>
      </div>
    </Dialog>
  );
}
