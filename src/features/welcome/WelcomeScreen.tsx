import { useCallback, useMemo, useState } from 'react';
import { executeAction, getAction } from '@/actions/registry';
import { KEYMAP_SCHEMES } from '@/actions/types';
import { SCHEME_TITLES, useKeymap } from '@/actions/keymap/keymap';
import { APP_NAME } from '@/app/brand';
import { platform } from '@/app/services';
import { useRecentWorkspaces, type RecentWorkspace } from '@/state/recentWorkspaces.store';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { showContextMenu } from '@/ui/menuStore';
import { UiIcon, type UiIconName } from '@/ui/icons/UiIcon';
import { VirtualList } from '@/ui/VirtualList';
import { setSetting, useSetting } from '@/features/settings/api';
import { openSettings } from '@/features/settings/dialogStore';
import { showCloneDialog } from '@/features/git/dialogs/InitCloneDialogs';
import { openWorkspace } from '@/features/project/workspaceOpen';
import { useThemes } from '@/features/themes/registry';
import './welcome.css';
import { writeClipboard } from '@/ui/clipboard';

type Page = 'projects' | 'customize' | 'learn';
const KIND_ICON: Record<string, UiIconName> = { solution: 'structure', project: 'package', folder: 'folder' };

export function relTime(t: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString();
}

type Row = { kind: 'header'; title: string } | { kind: 'item'; item: RecentWorkspace };

function Projects() {
  const items = useRecentWorkspaces((s) => s.items);
  const [q, setQ] = useState('');
  const rows = useMemo<Row[]>(() => {
    const t = q.trim().toLowerCase();
    const f = items.filter((i) => !t || `${i.name} ${i.path}`.toLowerCase().includes(t));
    const pinned = f.filter((i) => i.pinned);
    const rest = f.filter((i) => !i.pinned);
    return [
      ...(pinned.length ? [{ kind: 'header', title: 'Pinned' } as Row, ...pinned.map((item) => ({ kind: 'item', item }) as Row)] : []),
      ...(rest.length ? [...(pinned.length ? [{ kind: 'header', title: 'Recent' } as Row] : []), ...rest.map((item) => ({ kind: 'item', item }) as Row)] : []),
    ];
  }, [items, q]);

  const menu = useCallback((e: React.MouseEvent, i: RecentWorkspace): void => {
    showContextMenu(e, [
      { id: 'open', label: 'Open', run: () => void openWorkspace(i.path) },
      { id: 'pin', label: i.pinned ? 'Unpin' : 'Pin', run: () => useRecentWorkspaces.getState().togglePin(i.path) },
      { id: 'reveal', label: 'Show in Explorer', run: () => void platform().system.revealInOsExplorer(i.path) },
      { id: 'copy', label: 'Copy Path', run: () => void writeClipboard(i.path) },
      { id: 'remove', label: 'Remove from List', danger: true, run: () => useRecentWorkspaces.getState().remove(i.path) },
    ]);
  }, []);

  return (
    <div className="wl-page">
      <div className="wl-actions">
        <Button variant="primary" onClick={() => void executeAction('file.newSolution')}>New Solution</Button>
        <Button onClick={() => void executeAction('workspace.open')}>Open</Button>
        <Button onClick={() => void executeAction('workspace.openFolder')}>Open Folder</Button>
        <Button onClick={() => showCloneDialog({ onCloned: (p: string) => void openWorkspace(p) })}>Clone Repository</Button>
        <Button onClick={() => void executeAction('plugins.manage')}>Plugins</Button>
        <input className="input wl-search" type="search" aria-label="Search projects" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {getAction('profiler.open') && (
        <section className="wl-card" aria-label="Find performance problems">
          <div className="wl-card-text"><b>Find performance problems</b><span>See why a .NET app is slow, freezes or uses too much memory.</span></div>
          <Button onClick={() => void executeAction('profiler.open')}>Open Profiler</Button>
          <Button onClick={() => void executeAction('profiler.playground')}>Try the Playground</Button>
        </section>
      )}
      {rows.length === 0 ? (
        <div className="wl-empty">
          <div className="wl-empty-title">{items.length ? 'No matching projects' : `Welcome to ${APP_NAME}`}</div>
          {!items.length && <p>Create a new solution, open a folder, a <code>.sln</code>/<code>.slnx</code> or a <code>.csproj</code>, or clone a repository to get started. You can also drop a folder or solution onto this window.</p>}
        </div>
      ) : (
        <VirtualList
          className="wl-list"
          count={rows.length}
          rowHeight={48}
          ariaLabel="Recent projects"
          onActivate={(i) => { const r = rows[i]; if (r?.kind === 'item') void openWorkspace(r.item.path); }}
          renderRow={(i) => {
            const r = rows[i];
            if (!r) return null;
            if (r.kind === 'header') return <div className="wl-header">{r.title}</div>;
            const it = r.item;
            return (
              <div className="wl-item" onDoubleClick={() => void openWorkspace(it.path)} onClick={() => void openWorkspace(it.path)} onContextMenu={(e) => menu(e, it)} title={it.path}>
                <UiIcon name={KIND_ICON[it.kind] ?? 'folder'} size={20} />
                <div className="wl-item-text"><div className="wl-name">{it.name}{it.pinned && <span className="st-badge" style={{ marginLeft: 6 }}>pinned</span>}</div><div className="wl-path">{it.path}</div></div>
                <div className="wl-time">{relTime(it.lastOpened)}</div>
              </div>
            );
          }}
        />
      )}
    </div>
  );
}

function Customize() {
  const theme = useSetting<string>('appearance.theme');
  const themes = useThemes((s) => s.themes);
  const size = useSetting<number>('appearance.uiFontSize');
  const scheme = useKeymap((s) => s.scheme);
  return (
    <div className="wl-page wl-form">
      <h2>Customize</h2>
      <label>Color theme<Select value={theme} onChange={(v) => setSetting('appearance.theme', v)} options={[...themes.map((t) => ({ value: t.id, label: t.name })), { value: 'system', label: 'Sync with OS' }]} /></label>
      <label>Keymap<Select value={scheme} onChange={(v) => useKeymap.getState().setScheme(v as typeof scheme)} options={KEYMAP_SCHEMES.map((s) => ({ value: s, label: SCHEME_TITLES[s] }))} /></label>
      <label>UI font size<input className="input" type="number" min={10} max={20} value={size} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 10 && n <= 20) setSetting('appearance.uiFontSize', n); }} /></label>
      <div><Button onClick={() => openSettings('appearance')}>All settings…</Button></div>
    </div>
  );
}

function Learn() {
  return (
    <div className="wl-page wl-form">
      <h2>Learn</h2>
      <ul className="wl-tips">
        <li><b>Double Shift</b> — Search Everywhere: files, symbols, actions and settings.</li>
        <li><b>Ctrl+Alt+S</b> — Settings. <b>Ctrl+Shift+A</b> — Find Action.</li>
        <li><b>Persian &amp; RTL</b> — Settings ▸ Editor ▸ Persian &amp; RTL controls bidi, ZWNJ markers and Arabic variants.</li>
        <li><b>Low-end PC?</b> — turn on Power Save Mode (status bar) and watch the memory indicator.</li>
      </ul>
      <div><Button onClick={() => void executeAction('app.shortcuts')}>Keyboard Shortcuts</Button></div>
    </div>
  );
}

export default function WelcomeScreen() {
  const [page, setPage] = useState<Page>('projects');
  const [over, setOver] = useState(false);
  const kind = useWorkspace((s) => s.kind);
  void kind;
  const nav: { id: Page; label: string }[] = [{ id: 'projects', label: 'Projects' }, { id: 'customize', label: 'Customize' }, { id: 'learn', label: 'Learn' }];
  return (
    <div
      className="wl-root island"
      data-drop={over || undefined}
      onDragEnter={(e) => { if (e.dataTransfer.types.includes('Files')) setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={() => setOver(false)}
    >
      <nav className="wl-nav" aria-label="Welcome">
        <div className="wl-brand">Welcome to {APP_NAME}</div>
        {nav.map((n) => <button key={n.id} className="wl-nav-item" aria-current={page === n.id ? 'page' : undefined} data-selected={page === n.id || undefined} onClick={() => setPage(n.id)}>{n.label}</button>)}
        <span style={{ flex: 1 }} />
        <button className="wl-nav-item" onClick={() => openSettings()}><UiIcon name="settings" size={14} /> Settings</button>
      </nav>
      <main className="wl-main">{page === 'projects' ? <Projects /> : page === 'customize' ? <Customize /> : <Learn />}</main>
      {over && <div className="wl-drop">Drop a folder, solution or project to open it</div>}
    </div>
  );
}
