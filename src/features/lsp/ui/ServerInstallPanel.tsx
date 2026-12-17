import { useCallback, useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import type { LspInstallStatus, LspServerId } from '@/platform/types';
import { getLspSettings } from '../settings';
import { installOrUpdateServer, selectCsharpLsExecutable, selectRoslynFolder, ROSLYN_MIN_RUNTIME_MAJOR } from '../provisioning';
import { SERVER_NAMES } from '../provisioning/install';

const SERVERS: LspServerId[] = ['csharp-ls', 'roslyn'];

function describe(s: LspInstallStatus | undefined): string {
  if (!s) return 'unknown';
  if (s.state === 'ready') return `installed${s.version ? ` (${s.version})` : ''}${s.path ? ` – ${s.path}` : ''}`;
  if (s.state === 'not-installed') return 'not installed';
  return s.message || s.state;
}

/** Settings ▸ Language Servers: install / update / select a server. Desktop only (the browser preview has no provisioner). */
export function ServerInstallPanel() {
  const prov = platform().lsp.provisioner;
  const [status, setStatus] = useState<Partial<Record<LspServerId, LspInstallStatus>>>({});
  const [busy, setBusy] = useState<LspServerId | null>(null);
  const [progress, setProgress] = useState('');
  const [logDir, setLogDir] = useState('');
  const cfg = getLspSettings();

  const refresh = useCallback(async () => {
    if (!prov) return;
    const next: Partial<Record<LspServerId, LspInstallStatus>> = {};
    for (const id of SERVERS) next[id] = await prov.status(id).catch(() => undefined);
    setStatus(next);
  }, [prov]);

  useEffect(() => {
    void refresh();
    void platform().system.info().then((i) => setLogDir(`${i.appDataDir}\\logs`), () => undefined);
  }, [refresh]);

  if (!prov) return <div className="st-note">The browser preview uses a built-in demo language server; install options appear in the desktop app.</div>;

  const run = async (id: LspServerId, force: boolean): Promise<void> => {
    setBusy(id);
    setProgress('');
    await installOrUpdateServer(id, { force, onProgress: (t) => setProgress(t) });
    setBusy(null);
    setProgress('');
    await refresh();
  };

  return (
    <div>
      <div className="st-title">Installation</div>
      {SERVERS.map((id) => {
        const s = status[id];
        const installed = s?.state === 'ready';
        return (
          <div key={id} className="st-row">
            <span />
            <div className="st-body">
              <div className="st-title">{SERVER_NAMES[id]}</div>
              <div className="st-desc">{describe(s)}</div>
              {id === 'roslyn' && <div className="st-desc">Needs the .NET {ROSLYN_MIN_RUNTIME_MAJOR}+ runtime. About 65 MB, downloaded from nuget.org into data\tools\roslyn-ls.</div>}
              {id === 'csharp-ls' && <div className="st-desc">Installed with “dotnet tool install” into data\tools\csharp-ls; needs the .NET SDK.</div>}
              <div className="st-toolbar">
                <Button disabled={busy !== null} onClick={() => void run(id, installed)}>{installed ? 'Update' : 'Install'}</Button>
                {id === 'roslyn' ? <Button disabled={busy !== null} onClick={() => void selectRoslynFolder()}>Select server folder…</Button> : <Button disabled={busy !== null} onClick={() => void selectCsharpLsExecutable()}>Select executable…</Button>}
                {busy === id && <Button onClick={() => void prov.cancel(id)}>Cancel</Button>}
              </div>
            </div>
            <span />
          </div>
        );
      })}
      {progress && <div className="st-note" role="status">{progress}</div>}
      <div className="st-note">
        Selected paths: Roslyn = {cfg.roslynPath || '(auto: data\\tools)'}; csharp-ls = {cfg.csharpLsPath || '(auto: data\\tools)'}. Server log: Services ▸ Output ▸ Language Server{logDir ? `; files in ${logDir}` : ''}.
      </div>
    </div>
  );
}
