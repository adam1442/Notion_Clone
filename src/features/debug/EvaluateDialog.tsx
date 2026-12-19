import { useEffect, useRef, useState } from 'react';
import { platformReady } from '@/app/services';
import { Dialog } from '@/ui/Dialog';
import { evaluate, isCancelled, cancelEvaluations } from './evalService';
import { useDebug, type EvalResult } from './state';
import { useDebugUi } from './uiStore';
import { useWatches } from './watches';
import { VarRow } from './VariableTree';
import { Dropdown } from '@/ui/Select';

const HISTORY_KEY = 'debug.evalHistory';
let history: string[] | undefined;
async function loadHistory(): Promise<string[]> { if (!history) { const s = await (await platformReady).store.get<string[]>(HISTORY_KEY); history = Array.isArray(s) ? s.filter((x) => typeof x === 'string').slice(0, 30) : []; } return history; }
async function remember(expr: string): Promise<void> { const h = await loadHistory(); history = [expr, ...h.filter((x) => x !== expr)].slice(0, 30); await (await platformReady).store.set(HISTORY_KEY, history); }

/**
 * Plain textarea instead of an embedded Monaco instance: a second editor costs ~10–15 MB of heap on weak laptops and
 * its C# tokenizer would be disconnected from the project; the dialog needs text, Ctrl+Enter and history, nothing more.
 */
export default function EvaluateDialog() {
  const initial = useDebugUi((s) => s.evalText); const status = useDebug((s) => s.status); const epoch = useDebug((s) => s.epoch);
  const [text, setText] = useState(initial); const [repl, setRepl] = useState(false); const [hist, setHist] = useState<string[]>([]);
  const [out, setOut] = useState<{ state: 'idle' | 'loading' | 'ok' | 'error'; result?: EvalResult; error?: string; epoch?: number }>({ state: 'idle' });
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { void loadHistory().then(setHist); return () => cancelEvaluations('dialog'); }, []);
  useEffect(() => { area.current?.focus(); area.current?.select(); }, []);
  const run = async (): Promise<void> => {
    const expr = text.trim(); if (!expr) return;
    setOut({ state: 'loading' });
    try { const result = await evaluate(expr, repl || expr.includes('\n') ? 'repl' : 'watch', 'dialog'); setOut({ state: 'ok', result, epoch: useDebug.getState().epoch }); await remember(expr); setHist(history ?? []); }
    catch (e) { if (!isCancelled(e)) setOut({ state: 'error', error: e instanceof Error ? e.message : String(e) }); }
  };
  const paused = status === 'paused';
  const close = (): void => useDebugUi.getState().closeEval();
  const stale = out.state === 'ok' && out.epoch !== epoch;
  return (
    <Dialog open title="Evaluate Expression" onClose={close} width={620} buttons={[
      { id: 'eval', label: 'Evaluate (Ctrl+Enter)', disabled: !paused || !text.trim(), onClick: () => void run() },
      { id: 'watch', label: 'Add to Watches', disabled: !text.trim(), onClick: () => useWatches.getState().add(text) },
      { id: 'close', label: 'Close', onClick: close },
    ]}>
      <div className="debug-dialog">
        <label className="debug-dim" htmlFor="eval-input">Expression{repl ? ' or statements' : ''}:</label>
        <textarea id="eval-input" ref={area} className="debug-textarea" rows={5} spellCheck={false} dir="auto" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run(); } if (e.key === 'Enter') e.stopPropagation(); }} placeholder="e.g. items.Count + 1 — Ctrl+Enter evaluates" />
        <div className="debug-row-inline">
          <label><input type="checkbox" checked={repl} onChange={(e) => setRepl(e.target.checked)} /> Evaluate as statement (REPL context)</label>
          <Dropdown value="" onChange={(e) => { if (e.target.value) setText(e.target.value); }} aria-label="History" disabled={!hist.length}>
            <option value="">History ({hist.length})</option>{hist.map((h) => <option key={h} value={h}>{h.replace(/\s+/g, ' ').slice(0, 80)}</option>)}
          </Dropdown>
        </div>
        {!paused && <div className="debug-empty">Evaluation is available only while paused.</div>}
        <div className="debug-result">
          {out.state === 'loading' && <span className="debug-dim">Evaluating…</span>}
          {out.state === 'error' && <span className="debug-err">{out.error}</span>}
          {out.state === 'ok' && out.result && <><VarRow name={text.trim().split('\n')[0] ?? ''} value={out.result.result} type={out.result.type} reference={stale ? 0 : out.result.variablesReference} defaultOpen={false} />{stale && <div className="debug-dim">Result is from an earlier stop; evaluate again to expand it.</div>}</>}
        </div>
      </div>
    </Dialog>
  );
}
