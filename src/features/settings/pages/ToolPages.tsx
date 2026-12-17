import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { DotnetService, useDotnetInfo } from '@/features/dotnet/service';
import { useExplorer, type ExplorerOptions } from '@/features/explorer/explorerStore';
import { LanguageServerManager } from '@/features/lsp/LanguageServerManager';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { ServerInstallPanel } from '@/features/lsp/ui/ServerInstallPanel';
import { listSources } from '@/features/nuget/nugetApi';
import { getSetting } from '../api';
import { Select } from '@/ui/Select';
import { discover, selectRoot, useGit } from '@/features/git/controller';
import type { ShellProfile } from '@/platform/types';

const KEY = 'terminal.customProfiles';

export function TerminalProfilesPage() {
  const [custom, setCustom] = useState<ShellProfile[]>([]);
  const [detected, setDetected] = useState<ShellProfile[]>([]);
  useEffect(() => {
    void platform().store.get<ShellProfile[]>(KEY).then((l) => { if (Array.isArray(l)) setCustom(l); });
    void platform().pty.detectShells().then(setDetected, () => setDetected([]));
  }, []);
  const save = (l: ShellProfile[]): void => { setCustom(l); void platform().store.set(KEY, l); };
  const upd = (i: number, p: Partial<ShellProfile>): void => save(custom.map((c, j) => (j === i ? { ...c, ...p } : c)));
  return (
    <div>
      <div className="st-title">Detected shells</div>
      <div className="st-note">{detected.map((d) => d.name).join(', ') || 'none'}</div>
      <div className="st-title" style={{ marginTop: 10 }}>Custom shell profiles</div>
      <table className="st-table">
        <thead><tr><th>Name</th><th>Command</th><th>Arguments</th><th /></tr></thead>
        <tbody>
          {custom.map((c, i) => (
            <tr key={c.id}>
              <td><Input aria-label="Profile name" value={c.name} onChange={(e) => upd(i, { name: e.target.value })} /></td>
              <td><Input aria-label="Command" value={c.command} onChange={(e) => upd(i, { command: e.target.value })} /></td>
              <td><Input aria-label="Arguments" value={c.args.join(' ')} onChange={(e) => upd(i, { args: e.target.value.split(' ').filter(Boolean) })} /></td>
              <td><Button onClick={() => save(custom.filter((_, j) => j !== i))}>Remove</Button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="st-toolbar"><Button onClick={() => save([...custom, { id: `custom-${Date.now().toString(36)}`, name: 'New profile', command: '', args: [] }])}>Add profile</Button></div>
      <div className="st-note">Custom profiles appear in the terminal’s profile menu after reopening the Terminal window. Environment variables are set under “Environment” below.</div>
    </div>
  );
}

const EXPLORER_OPTIONS: { key: keyof ExplorerOptions; label: string }[] = [
  { key: 'showHidden', label: 'Show hidden files' },
  { key: 'showBinObj', label: 'Show bin and obj folders' },
  { key: 'nesting', label: 'Nest dependent files (Foo.cs under Foo.razor, …)' },
  { key: 'alwaysSelectOpened', label: 'Always select opened file' },
  { key: 'compact', label: 'Compact middle packages' },
  { key: 'showMembers', label: 'Show members of C# files (expand a .cs file; uses the language server)' },
];

export function ExplorerPage() {
  const options = useExplorer((s) => s.options);
  return (
    <div>
      {EXPLORER_OPTIONS.map((o) => (
        <div key={o.key} className="st-row"><span /><div className="st-body"><Checkbox checked={options[o.key] === true} onChange={(v) => useExplorer.getState().setOption(o.key, v as never)} label={o.label} /></div><span /></div>
      ))}
      <div className="st-note" style={{ marginTop: 8 }}>Hidden names are edited below; “Show hidden files” reveals them.</div>
    </div>
  );
}

export function DotnetPage() {
  const info = useDotnetInfo((s) => s.info);
  const root = useWorkspace((s) => s.root);
  const [resolved, setResolved] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  useEffect(() => {
    void DotnetService.info();
    void listSources().then(setSources, () => setSources([]));
    if (root) void DotnetService.resolveSdkFor(root).then((r) => setResolved(`${r.used?.version ?? 'none'} (${r.source}${r.warning ? ` — ${r.warning}` : ''})`));
  }, [root]);
  return (
    <div>
      <div className="st-toolbar"><Button onClick={() => void DotnetService.info(true)}>Rescan SDKs</Button><span className="st-note">{info.dotnetPath}</span></div>
      <table className="st-table">
        <thead><tr><th>SDK</th><th>Location</th></tr></thead>
        <tbody>{info.sdks.map((s) => <tr key={s.version}><td>{s.version}</td><td className="st-unit">{s.path}</td></tr>)}</tbody>
      </table>
      {info.sdks.length === 0 && <div className="st-note">No SDK found. Set “dotnet path” below if it is not on PATH.</div>}
      {root && <div className="st-note" style={{ marginTop: 6 }}>SDK used for this workspace (global.json): <b>{resolved || '…'}</b></div>}
      <div className="st-title" style={{ marginTop: 10 }}>NuGet sources in effect</div>
      <pre className="st-pre">{sources.join('\n') || 'nuget.org (default)'}</pre>
    </div>
  );
}

export function LanguageServersPage() {
  const st = useLanguageServerStatus();
  return (
    <div>
      <div className="st-toolbar">
        <span className="st-badge" style={{ fontSize: 12 }}>{st.state}{st.demo ? ' (demo server)' : ''}</span>
        <Button onClick={() => void LanguageServerManager.restart()}>Restart</Button>
        <Button onClick={() => void LanguageServerManager.stop()}>Stop</Button>
      </div>
      <ServerInstallPanel />
    </div>
  );
}

export function GitPage() {
  const [out, setOut] = useState('');
  const roots = useGit((s) => s.roots);
  const active = useGit((s) => s.root);
  const workspaceRoot = useGit((s) => s.workspaceRoot);
  return (
    <div>
      <div className="st-title">Git Roots</div>
      {roots.length === 0 ? (
        <div className="st-note">No repository was found in the workspace. Use VCS ▸ Create Git Repository…</div>
      ) : (
        <div className="st-row"><span /><div className="st-body">
          <Select aria-label="Active Git root" value={active ?? roots[0]} onChange={selectRoot} options={roots.map((r) => ({ value: r, label: r }))} />
          <div className="st-desc">{roots.length} repositor{roots.length === 1 ? 'y' : 'ies'} detected under the workspace; the Commit, Git and Branches windows use the selected one.</div>
        </div><span /></div>
      )}
      <div className="st-toolbar"><Button disabled={!workspaceRoot} onClick={() => void discover(workspaceRoot)}>Rescan roots</Button></div>
      <div className="st-toolbar">
        <Button onClick={() => {
          const cmd = getSetting<string>('git.executablePath').trim() || 'git';
          setOut('Testing…');
          void platform().process.run({ command: cmd, args: ['--version'], timeoutMs: 8000 }).then((r) => setOut(r.code === 0 ? r.stdout.trim() : `Failed (exit ${r.code}): ${r.stderr.trim()}`), (e) => setOut(`Failed: ${e instanceof Error ? e.message : String(e)}`));
        }}>Test git executable</Button>
        <span className="st-note" role="status">{out}</span>
      </div>
    </div>
  );
}

export function notifyReset(): void { notify({ kind: 'info', title: 'Settings reset' }); }
