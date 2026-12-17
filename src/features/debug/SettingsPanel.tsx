import { useState } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { setSetting, useSetting } from '@/features/settings/api';
import { useSettings } from '@/state/settings.store';
import { useDebug } from './state';
import { discoverAdapter, validateAdapter } from './discovery';
import { DEBUG_SETTINGS } from './settings';

type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text?: string };
/** Custom panel rendered above the generated form of Settings ▸ Build, Execution, Deployment ▸ Debugger. */
export default function DebuggerSettingsPanel() {
  const path = useSetting<string>('debug.netcoredbgPath'); const sessionVersion = useDebug((s) => s.adapterVersion);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const test = async (p = path): Promise<void> => {
    setStatus({ kind: 'busy', text: 'Testing…' });
    try {
      const info = p ? await validateAdapter(p) : await discoverAdapter();
      if (!info) setStatus({ kind: 'error', text: 'netcoredbg was not found. Browse to netcoredbg.exe or download it from github.com/Samsung/netcoredbg/releases.' });
      else { if (!p) setSetting('debug.netcoredbgPath', info.path); setStatus({ kind: 'ok', text: `${info.version} — ${info.path}` }); }
    } catch (e) { setStatus({ kind: 'error', text: e instanceof Error ? e.message : String(e) }); }
  };
  const browse = async (): Promise<void> => {
    const picked = await platform().dialog.pickFile({ title: 'Select netcoredbg.exe', filters: [{ name: 'Executable', extensions: ['exe'] }] });
    if (picked) { setSetting('debug.netcoredbgPath', picked); await test(picked); }
  };
  const reset = (): void => { if (window.confirm('Reset all debugger settings to their defaults?')) for (const d of DEBUG_SETTINGS) useSettings.getState().resetValue(d.key, 'both'); };
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="debug-settings-row">
        <label htmlFor="dbg-path" style={{ minWidth: 110 }}>netcoredbg path</label>
        <input id="dbg-path" className="input" value={path} placeholder="(auto-detect: settings, PATH, app data, C:\netcoredbg)" spellCheck={false} onChange={(e) => setSetting('debug.netcoredbgPath', e.target.value)} />
        <Button onClick={() => void browse()}>Browse…</Button>
        <Button onClick={() => void test()}>{path ? 'Test' : 'Detect'}</Button>
      </div>
      <div role="status" className={status.kind === 'error' ? 'debug-err' : 'debug-dim'}>
        {status.text ?? (sessionVersion ? `Last session used: ${sessionVersion}` : 'Version is shown after Test or the first session.')}
      </div>
      <div className="debug-settings-row" style={{ marginTop: 10 }}><Button onClick={reset}>Reset debugger settings</Button><span className="debug-dim">Settings marked “restart required” apply to the next debug session; the rest apply live.</span></div>
    </div>
  );
}
