import { useEffect, useState } from 'react';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { notify } from '@/state/notifications.store';
import { PreviewPane } from '../PreviewPane';
import { SCOPES, ResultsList, Toggles } from './FindParts';
import { useFind } from './findStore';
import { applyReplace, planReplace, type ReplacePlan } from './replace';
import { useReplaceRequest, type ReplaceRequest } from './replaceUi';
import { useFindRows } from './useFindUi';

export default function FindToolWindow() {
  const o = useFind((s) => s.opts);
  const setOpts = useFind((s) => s.setOpts);
  const status = useFind((s) => s.status);
  const total = useFind((s) => s.total);
  const files = useFind((s) => s.fileCount);
  const error = useFind((s) => s.error);
  const ms = useFind((s) => s.ms);
  const sel = useFind((s) => s.sel);
  const { rows, active, setActive, listRef, open } = useFindRows();
  const [plan, setPlan] = useState<ReplacePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const req = useReplaceRequest((s) => s.req);

  const start = async (kind: ReplaceRequest): Promise<void> => {
    const st = useFind.getState();
    const r0 = rows[active];
    const r = r0 && r0.t !== 'proj' ? r0 : undefined;
    const filter = kind === 'all' || !r ? undefined : kind === 'file' ? { path: r.g.path } : r.t === 'match' ? { path: r.g.path, line: r.m.line, col: r.m.col } : { path: r.g.path };
    try { setPlan(await planReplace(st.opts, st.groups, filter)); } catch (e) { notify({ kind: 'error', title: 'Replace', message: e instanceof Error ? e.message : String(e) }); }
  };
  useEffect(() => { if (req) { useReplaceRequest.setState({ req: null }); void start(req); } }); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = async (): Promise<void> => {
    if (!plan) return;
    setBusy(true);
    try {
      await applyReplace(plan, useFind.getState().opts);
      notify({ kind: 'info', title: 'Replace in Files', message: `${plan.edits.length} replacement(s) in ${plan.files} file(s)${plan.skipped ? `, ${plan.skipped} stale match(es) skipped` : ''}. Use Undo in the notification to revert.`, timeoutMs: 8000 });
      setPlan(null);
      useFind.getState().run();
    } catch (e) {
      notify({ kind: 'error', title: 'Replace failed', message: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  };

  return (
    <div className="fw">
      <div className="fw-bar">
        <input className="fw-input" dir="auto" placeholder="Find" value={o.pattern} spellCheck={false} onChange={(e) => setOpts({ pattern: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && useFind.getState().run()} aria-label="Find" />
        <input className="fw-input" dir="auto" placeholder="Replace ($1…)" value={o.replace} spellCheck={false} onChange={(e) => setOpts({ replace: e.target.value })} aria-label="Replace" />
        <Toggles o={o} set={setOpts} />
        <input className="fi-mini" value={o.mask} placeholder="File mask" spellCheck={false} onChange={(e) => setOpts({ mask: e.target.value })} aria-label="File mask" />
        <select className="fi-mini" value={o.scope} onChange={(e) => setOpts({ scope: e.target.value as typeof o.scope })} aria-label="Scope">{SCOPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        <IconButton icon="refresh" title="Rerun" size="sm" onClick={() => useFind.getState().run()} />
        <IconButton icon="stop" title="Stop" size="sm" disabled={status !== 'running'} onClick={() => useFind.getState().cancel()} />
        <IconButton icon="collapse-all" title="Collapse All" size="sm" onClick={() => useFind.getState().collapseAll(true)} />
        <IconButton icon="expand-all" title="Expand All" size="sm" onClick={() => useFind.getState().collapseAll(false)} />
        <button className="fi-btn" disabled={!total} onClick={() => void start('all')}>Replace All…</button>
        <button className="fi-btn" disabled={!total} onClick={() => void start('file')}>Replace in File…</button>
        <button className="fi-btn" disabled={!total} onClick={() => void start('match')}>Replace This…</button>
      </div>
      <div className="fw-main">
        <div className="fw-list">
          {error ? <div className="se-empty err">{error}</div> : rows.length ? <ResultsList rows={rows} active={active} onActive={setActive} onOpen={open} listRef={listRef} /> : <div className="se-empty">{status === 'running' ? 'Searching…' : o.pattern ? 'No matches' : 'Use Ctrl+Shift+F to search the workspace'}</div>}
        </div>
        <PreviewPane className="fw-preview" path={sel?.path} line={sel?.line} column={sel?.col} length={sel?.len} />
      </div>
      <div className="se-foot">
        <span>{total.toLocaleString()} matches in {files.toLocaleString()} files · {ms.toFixed(0)} ms{status === 'running' ? ' · searching…' : ''}</span>
        {status === 'capped' ? <span className="warn">Result limit ({o.maxResults.toLocaleString()}) reached — refine the query.</span> : null}
      </div>
      <Dialog open={!!plan} title="Replace in Files" onClose={() => setPlan(null)} width={640} buttons={[{ id: 'c', label: 'Cancel', onClick: () => setPlan(null) }, { id: 'r', label: busy ? 'Replacing…' : `Replace ${plan?.edits.length ?? 0}`, primary: true, disabled: busy || !plan?.edits.length, onClick: () => void confirm() }]}>
        {plan ? (
          <div className="fw-plan">
            <p>{plan.edits.length} replacement(s) in {plan.files} file(s){plan.skipped ? ` — ${plan.skipped} stale match(es) will be skipped` : ''}. Preview of the first {Math.min(8, plan.edits.length)}:</p>
            {plan.edits.slice(0, 8).map((e, i) => (<div key={i} className="fw-diff"><div className="del" dir="auto">− {e.before}</div><div className="add" dir="auto">+ {e.after}</div></div>))}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
