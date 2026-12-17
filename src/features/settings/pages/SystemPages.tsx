import { useState } from 'react';
import { executeAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { confirmDialog } from '@/features/project/dialogs';
import { useResources } from '@/features/resources/monitor';
import { closeIdleTabs, collapseToolWindows, freeMemory, restartLanguageServer, runGcHint } from '@/features/resources/resourceActions';
import { resetAllSettings } from '../api';

const mb = (b: number): string => `${Math.round(b / 1048576)} MB`;

export function MemoryPage() {
  const latest = useResources((s) => s.latest);
  const [msg, setMsg] = useState('');
  return (
    <div>
      <div className="st-title">Current usage</div>
      <div className="st-note">App: {latest ? mb(latest.app) : '—'} · Child processes: {latest ? mb(latest.childTotal) : '—'}</div>
      <div className="st-toolbar">
        <Button variant="primary" onClick={() => void freeMemory().then((r) => setMsg(r.summary))}>Free Memory</Button>
        <Button onClick={() => setMsg(runGcHint() ? 'GC hint sent.' : 'gc() is not exposed in this runtime (start with --expose-gc).')}>GC hint</Button>
        <Button onClick={() => void restartLanguageServer()}>Restart language server</Button>
        <Button onClick={() => setMsg(`Closed ${closeIdleTabs()} idle tab(s).`)}>Close idle tabs</Button>
        <Button onClick={() => collapseToolWindows()}>Collapse tool windows</Button>
      </div>
      <div className="st-note" role="status">{msg}</div>
    </div>
  );
}

export function AdvancedPage() {
  return (
    <div>
      <div className="st-toolbar">
        <Button onClick={() => void executeAction('perf.startupProfiler')}>Show Startup Profiler</Button>
        <Button onClick={() => void executeAction('app.openSettingsFolder')}>Open settings folder</Button>
        <Button onClick={() => void executeAction('window.resetLayout')}>Reset layout</Button>
        <Button onClick={() => void confirmDialog({ title: 'Reset all settings', message: 'Every setting returns to its default. Continue?', confirmLabel: 'Reset' }).then((yes) => { if (yes) resetAllSettings(); })}>Reset all settings…</Button>
      </div>
      <div className="st-note">Settings folder: {platform().system.capabilities.nativeFs ? 'the portable data directory next to the executable' : 'browser storage (no folder in the web preview)'}.</div>
    </div>
  );
}
