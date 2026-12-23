import { DebugButton } from './DebugButton';
import { useState, type DragEvent } from 'react';
import { writeClipboard } from '@/ui/clipboard';
import { useDebug } from './state';
import { useWatches, refreshAllWatches, type Watch } from './watches';
import { DRAG_TYPE, VarRow } from './VariableTree';

function WatchRow({ w, index, count }: { w: Watch; index: number; count: number }) {
  const [editing, setEditing] = useState(false); const [text, setText] = useState(w.expr);
  const st = useWatches.getState();
  const commit = (): void => { setEditing(false); if (text.trim() !== w.expr) st.edit(w.id, text); };
  const nameNode = editing
    ? <input className="debug-inline-input" autoFocus value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setText(w.expr); setEditing(false); } e.stopPropagation(); }} />
    : <span className="debug-name" onDoubleClick={() => { setText(w.expr); setEditing(true); }}>{w.expr}</span>;
  return <VarRow name={w.expr} nameNode={nameNode} value={w.result?.result ?? ''} type={w.result?.type} reference={w.result?.variablesReference ?? 0} error={w.error} loading={w.loading}
    menu={[
      { id: 'w-edit', label: 'Edit Watch', run: () => { setText(w.expr); setEditing(true); } },
      { id: 'w-del', label: 'Remove Watch', run: () => st.remove(w.id) },
      { id: 'w-up', label: 'Move Up', disabled: index === 0, run: () => st.move(w.id, -1) },
      { id: 'w-down', label: 'Move Down', disabled: index === count - 1, run: () => st.move(w.id, 1) },
      { id: 'w-copy', label: 'Copy Watch Expression', run: () => void writeClipboard(w.expr) },
    ]}
    actions={<><DebugButton icon="arrow-up" title="Move up" disabled={index === 0} onClick={() => st.move(w.id, -1)} /><DebugButton icon="arrow-down" title="Move down" disabled={index === count - 1} onClick={() => st.move(w.id, 1)} /><DebugButton icon="close" title="Remove" onClick={() => st.remove(w.id)} /></>} />;
}
export default function WatchesPanel() {
  const items = useWatches((s) => s.items); const status = useDebug((s) => s.status); const [text, setText] = useState(''); const [over, setOver] = useState(false);
  const add = (): void => { if (text.trim()) { useWatches.getState().add(text); setText(''); } };
  const onDrop = (e: DragEvent): void => { e.preventDefault(); setOver(false); const expr = e.dataTransfer.getData(DRAG_TYPE) || e.dataTransfer.getData('text/plain'); if (expr.trim()) useWatches.getState().add(expr); };
  return (
    <div className={`debug-watches${over ? ' drop' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE) || e.dataTransfer.types.includes('text/plain')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <div className="debug-controls">
        <input className="debug-input" placeholder="Add watch expression (Enter)…" value={text} spellCheck={false} dir="auto" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <DebugButton icon="plus" onClick={add} disabled={!text.trim()} title="Add watch" />
        <DebugButton icon="refresh" onClick={() => void refreshAllWatches()} disabled={status !== 'paused'} title="Re-evaluate all watches" />
        <DebugButton icon="trash" onClick={() => useWatches.getState().clearAll()} disabled={!items.length} title="Remove all watches" />
      </div>
      <div className="debug-scroll">
        {items.length === 0 && <div className="debug-empty">No watches. Type an expression above, drag a variable here, or use “Add to Watches” in the editor.</div>}
        {status !== 'paused' && items.length > 0 && <div className="debug-empty">Values are evaluated while the debuggee is paused.</div>}
        {items.map((w, i) => <WatchRow key={w.id} w={w} index={i} count={items.length} />)}
      </div>
    </div>
  );
}
