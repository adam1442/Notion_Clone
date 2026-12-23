import { DebugButton } from './DebugButton';
import { useEffect, useRef, useState } from 'react';
import { showContextMenu } from '@/ui/menuStore';
import { writeClipboard } from '@/ui/clipboard';
import { evaluate, isCancelled } from './evalService';
import { clearRepl, pushRepl, useDebug } from './state';
import { VarRow } from './VariableTree';

const history: string[] = [];
export default function ReplPanel() {
  const entries = useDebug((s) => s.repl); const status = useDebug((s) => s.status); const epoch = useDebug((s) => s.epoch);
  const [text, setText] = useState(''); const [wrap, setWrap] = useState(true); const [cursor, setCursor] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [entries.length]);
  const paused = status === 'paused';
  const submit = async (): Promise<void> => {
    const expr = text.trim(); if (!expr || !paused) return;
    setText(''); setCursor(-1); if (history[0] !== expr) history.unshift(expr); history.length = Math.min(history.length, 100);
    pushRepl('input', expr);
    try { const r = await evaluate(expr, 'repl', 'repl'); pushRepl('result', r.result, r); }
    catch (e) { if (!isCancelled(e)) pushRepl('error', e instanceof Error ? e.message : String(e)); }
  };
  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); }
    else if (e.key === 'ArrowUp' && !text.includes('\n') || e.key === 'ArrowUp' && cursor >= 0) { if (history.length) { e.preventDefault(); const n = Math.min(cursor + 1, history.length - 1); setCursor(n); setText(history[n] ?? ''); } }
    else if (e.key === 'ArrowDown' && cursor >= 0) { e.preventDefault(); const n = cursor - 1; setCursor(n); setText(n >= 0 ? history[n] ?? '' : ''); }
  };
  return (
    <div className="debug-panel">
      <div className="debug-controls">
        <DebugButton icon="trash" onClick={clearRepl} title="Clear console" />
        <label><input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} /> Soft-wrap</label>
        <span className="debug-dim">Enter evaluates · Shift+Enter new line · ↑/↓ history</span>
      </div>
      <div className={`debug-scroll debug-repl${wrap ? ' wrap' : ''}`} onContextMenu={(e) => showContextMenu(e, [{ id: 'clear', label: 'Clear Console', run: clearRepl }, { id: 'copy', label: 'Copy All', run: () => void writeClipboard(entries.map((x) => `${x.kind === 'input' ? '> ' : ''}${x.text}`).join('\n')) }])}>
        {entries.length === 0 && <div className="debug-empty">Debug Console — evaluate expressions against the selected frame while paused. Debugger messages appear here.</div>}
        {entries.map((x) => x.kind === 'result' && x.result && x.result.variablesReference && x.epoch === epoch
          ? <VarRow key={x.id} name="" value={x.result.result} type={x.result.type} reference={x.result.variablesReference} />
          : <div key={x.id} className={`debug-line ${x.kind}`} dir="auto">{x.kind === 'input' ? '› ' : ''}{x.text}{x.kind === 'result' && x.result?.type ? <span className="debug-type"> {x.result.type}</span> : null}</div>)}
        <div ref={end} />
      </div>
      <div className="debug-repl-input">
        <textarea rows={1} dir="auto" spellCheck={false} value={text} disabled={!paused} onChange={(e) => { setText(e.target.value); setCursor(-1); }} onKeyDown={key}
          placeholder={paused ? 'Evaluate expression…' : 'Evaluation is available only while paused'} />
      </div>
    </div>
  );
}
