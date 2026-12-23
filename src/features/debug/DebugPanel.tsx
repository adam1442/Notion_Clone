import { lazy, Suspense, useMemo, useState } from 'react';
import { useSetting } from '@/features/settings/api';
import { LineRing } from '@/features/dotnet/taskRunner';
import { ConsoleView } from '@/features/run/ConsoleView';
import { writeClipboard } from '@/ui/clipboard';
import { showContextMenu } from '@/ui/menuStore';
import { DebugSession } from './session';
import { useDebug, type Frame } from './state';
import { useDebugUi, type DebugTab } from './uiStore';
import { VarRow } from './VariableTree';
import { ExceptionBanner } from './ExceptionBanner';
import { copyStackTrace, exportVariablesText } from './exporters';
import { useWatches } from './watches';
import WatchesPanel from './WatchesPanel';
import ReplPanel from './ReplPanel';
import { Dropdown } from '@/ui/Select';
import { DebugButton } from './DebugButton';

function Controls() {
  const status = useDebug((s) => s.status); const adapterVersion = useDebug((s) => s.adapterVersion); const attached = useDebug((s) => s.attached); const reason = useDebug((s) => s.stopReason);
  const paused = status === 'paused';
  return (
    <div className="debug-controls">
      <DebugButton icon="debug-rerun" disabled={status === 'idle' || attached} title="Rerun (restart the debug session)" onClick={() => void DebugSession.restart()} />
      <DebugButton icon="debug-resume" disabled={!paused} title="Resume Program (F9)" onClick={() => void DebugSession.command('continue')} />
      <DebugButton icon="debug-pause" disabled={status !== 'running'} title="Pause Program" onClick={() => void DebugSession.command('pause')} />
      {attached
        ? <DebugButton icon="debug-detach" disabled={status === 'idle'} title="Detach (the process keeps running)" onClick={() => void DebugSession.stop(true)} />
        : <DebugButton icon="debug-stop" disabled={status === 'idle'} title="Stop (Ctrl+F2)" onClick={() => void DebugSession.stop(true)} />}
      <span className="dbg-sep" />
      <DebugButton icon="debug-step-over" disabled={!paused} title="Step Over (F8)" onClick={() => void DebugSession.command('next')} />
      <DebugButton icon="debug-step-into" disabled={!paused} title="Step Into (F7)" onClick={() => void DebugSession.command('stepIn')} />
      <DebugButton icon="debug-step-out" disabled={!paused} title="Step Out (Shift+F8)" onClick={() => void DebugSession.command('stepOut')} />
      <DebugButton icon="debug-run-to-cursor" disabled={!paused} title="Run to Cursor (Alt+F9)" onClick={() => void DebugSession.runToCursor()} />
      <span className="dbg-sep" />
      <DebugButton icon="debug-evaluate" disabled={!paused} title="Evaluate Expression (Alt+F8)" onClick={() => useDebugUi.getState().openEval()} />
      <DebugButton icon="debug-breakpoints" title="View Breakpoints (Ctrl+Shift+F8)" onClick={() => useDebugUi.getState().openBreakpoints()} />
      <span className="debug-dim" title={adapterVersion}>{status}{reason && paused ? ` (${reason})` : ''}{adapterVersion ? ` · ${adapterVersion}` : ''}</span>
    </div>
  );
}
function frameMenu(f: Frame) {
  return [
    { id: 'f-copy-stack', label: 'Copy Stack Trace', run: () => void copyStackTrace() },
    { id: 'f-copy', label: 'Copy Frame', run: () => void writeClipboard(`${f.name} ${f.source?.path ?? ''}:${f.line}`) },
    { id: 'f-show', label: 'Show Source', disabled: !f.source?.path, run: () => void DebugSession.selectFrame(f) },
  ];
}
function DebuggerTab() {
  const threads = useDebug((s) => s.threads); const threadId = useDebug((s) => s.threadId); const frames = useDebug((s) => s.frames); const frameId = useDebug((s) => s.frameId);
  const scopes = useDebug((s) => s.scopes); const totalFrames = useDebug((s) => s.totalFrames); const exception = useDebug((s) => s.exception);
  return (
    <div className="debug-columns">
      <div className="debug-frames">
        <div className="debug-controls">
          <Dropdown value={threadId ?? ''} onChange={(e) => void DebugSession.refresh(Number(e.target.value))} aria-label="Thread">{threads.map((t) => <option key={t.id} value={t.id}>{t.name || `Thread ${t.id}`}</option>)}</Dropdown>
          <DebugButton icon="copy" disabled={!frames.length} onClick={() => void copyStackTrace()} title="Copy the stack trace as text" />
        </div>
        {frames.map((f) => <button key={f.id} className={`debug-row ${frameId === f.id ? 'selected' : ''}`} style={{ opacity: f.source?.path ? 1 : .55 }} onContextMenu={(e) => showContextMenu(e, frameMenu(f))} onClick={() => void DebugSession.selectFrame(f)} title={f.name}>{f.name} {f.source?.path ? `— ${f.source.name ?? f.source.path}:${f.line}` : '(external)'}</button>)}
        {frames.length > 0 && (totalFrames === undefined ? frames.length % 20 === 0 : frames.length < totalFrames) && <button className="debug-row" onClick={() => void DebugSession.loadMoreFrames()}>Load more frames</button>}
      </div>
      <div className="debug-variables">
        {exception && <ExceptionBanner />}
        <div className="debug-controls"><DebugButton icon="upload" disabled={!scopes.length} onClick={() => void exportVariablesText()} title="Export variables (copy all variables of this frame as text)" /></div>
        {scopes.map((s, i) => <VarRow key={`${s.name}:${i}`} name={s.name} value="" reference={s.variablesReference} defaultOpen={i === 0 && !s.expensive} />)}
      </div>
    </div>
  );
}
function OutputTab() {
  const output = useDebug((s) => s.output); const [follow, setFollow] = useState(true);
  const ring = useMemo(() => { const r = new LineRing(20000); for (const line of output.split('\n')) r.push(line); return r; }, [output]);
  return <ConsoleView source={ring} version={output.length} follow={follow} onFollowChange={setFollow} />;
}
const BASE_TABS: [DebugTab, string][] = [['debugger', 'Debugger'], ['watches', 'Watches'], ['console', 'Console'], ['output', 'Output']];
const DapLogPanel = lazy(() => import('./DapLogPanel'));
export default function DebugPanel() {
  const stored = useDebugUi((s) => s.tab); const logOn = useSetting<boolean>('debug.logDapTraffic');
  const tab = stored === 'dapLog' && !logOn ? 'debugger' : stored; const TABS: [DebugTab, string][] = logOn ? [...BASE_TABS, ['dapLog', 'Protocol Log']] : BASE_TABS;
  const watchCount = useWatches((s) => s.items.length);
  return (
    <div className="debug-panel">
      <Controls />
      <div className="debug-tabs" role="tablist">{TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => useDebugUi.getState().setTab(id)}>{label}{id === 'watches' && watchCount ? ` (${watchCount})` : ''}</button>)}</div>
      {tab === 'debugger' ? <DebuggerTab /> : tab === 'watches' ? <WatchesPanel /> : tab === 'console' ? <ReplPanel /> : tab === 'output' ? <OutputTab />
        : <Suspense fallback={null}><DapLogPanel /></Suspense>}
    </div>
  );
}
