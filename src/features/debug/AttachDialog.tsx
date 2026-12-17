import { useCallback, useEffect, useMemo, useState } from 'react';
import { Dialog } from '@/ui/Dialog';
import { DebugSession } from './session';
import { useDebug } from './state';
import { useDebugUi } from './uiStore';
import { lastAttach, listProcesses, rememberAttach, type ProcInfo } from './processes';

export default function AttachDialog() {
  const [all, setAll] = useState<ProcInfo[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState<string>();
  const [filter, setFilter] = useState(''); const [dotnetOnly, setDotnetOnly] = useState(true); const [pid, setPid] = useState<number>();
  const busy = useDebug((s) => s.status !== 'idle');
  const refresh = useCallback(async () => {
    setLoading(true); setErr(undefined);
    try { const [list, last] = await Promise.all([listProcesses(), lastAttach()]); setAll(list); setPid((cur) => cur ?? list.find((x) => last && x.name === last.name)?.pid); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const rows = useMemo(() => { const f = filter.trim().toLowerCase(); return all.filter((p) => (!dotnetOnly || p.dotnet) && (!f || `${p.name} ${p.pid} ${p.commandLine ?? ''} ${p.title ?? ''} ${p.user ?? ''}`.toLowerCase().includes(f))); }, [all, filter, dotnetOnly]);
  const close = (): void => useDebugUi.getState().closeAttach();
  const chosen = all.find((p) => p.pid === pid);
  const attach = (p: ProcInfo | undefined = chosen): void => { if (!p || busy) return; void rememberAttach(p); close(); void DebugSession.start(undefined, p.pid); };
  return (
    <Dialog open title="Attach to Process" onClose={close} width={820} buttons={[
      { id: 'refresh', label: 'Refresh', onClick: () => void refresh() },
      { id: 'attach', label: 'Attach', primary: true, disabled: !chosen || busy, onClick: () => attach() },
      { id: 'cancel', label: 'Cancel', onClick: close },
    ]}>
      <div className="debug-dialog">
        <div className="debug-row-inline">
          <input className="debug-input" style={{ flex: 1 }} autoFocus placeholder="Filter by name, PID, command line, title, user…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <label><input type="checkbox" checked={dotnetOnly} onChange={(e) => setDotnetOnly(e.target.checked)} /> .NET processes only</label>
        </div>
        {err && <div className="debug-err">{err}</div>}
        <div className="attach-table">
          <table><thead><tr><th>Name</th><th>PID</th><th>Command line / title</th><th>User</th></tr></thead>
            <tbody>{loading ? <tr><td colSpan={4} className="debug-dim">Loading…</td></tr> : rows.map((p) => (
              <tr key={p.pid} className={p.pid === pid ? 'sel' : ''} onClick={() => setPid(p.pid)} onDoubleClick={() => attach(p)}>
                <td>{p.name}</td><td>{p.pid}</td><td title={p.commandLine ?? p.title}>{p.commandLine ?? p.title ?? ''}</td><td>{p.user ?? ''}</td></tr>))}
              {!loading && rows.length === 0 && <tr><td colSpan={4} className="debug-dim">No matching processes.{dotnetOnly ? ' Untick “.NET processes only” to see everything.' : ''}</td></tr>}</tbody></table>
        </div>
        <div className="debug-dim">“.NET only” is a heuristic: dotnet host processes, or an .exe with a sibling .runtimeconfig.json. Run the editor as Administrator to debug elevated processes. Stopping an attached session detaches and leaves the process running.</div>
        {busy && <div className="debug-err">A debug session is already active — stop it first.</div>}
      </div>
    </Dialog>
  );
}
