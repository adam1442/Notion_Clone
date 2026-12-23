import { useState, type ReactElement } from 'react';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { EditorService } from '@/features/editor/service/EditorService';
import { useActiveTheme } from '@/features/themes/active';
import { reloadThemes, restoreDefaultThemes, themesDir } from '@/features/themes/manager';
import { useThemes } from '@/features/themes/registry';
import { setSetting, useSetting } from '../api';
import { useSettingsDialog } from '../dialogStore';

/** Settings ▸ Appearance ▸ Themes: the themes found in `data/themes`, one folder each, described by a `theme.json`. */
export function ThemesPage(): ReactElement {
  const themes = useThemes((s) => s.themes);
  const problems = useThemes((s) => s.problems);
  const dir = useThemes((s) => s.dir);
  const active = useActiveTheme((s) => s.theme);
  const current = useSetting<string>('appearance.theme');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    try { await fn(); } catch (e) { notify({ kind: 'error', title: 'Themes', message: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); }
  };
  const openFile = (path: string): void => { useSettingsDialog.getState().close(); void EditorService.openFile(path); };

  return (
    <div>
      <div className="st-title">Themes</div>
      <div className="st-note">
        Every theme is a folder in <code>{dir || 'data/themes'}</code> with a <code>theme.json</code>. Edit the file (it reloads as soon as you save it) or drop in a new folder.
        The theme decides the colors of the IDE, the editor, the syntax highlighting per language and the dark / light variant of the icons.
      </div>
      <div className="st-toolbar">
        <Button disabled={busy} onClick={() => void run(async () => { await reloadThemes(); })}>Reload themes</Button>
        <Button disabled={busy} onClick={() => void run(async () => { await platform().system.revealInOsExplorer(await themesDir()); })}>Open themes folder</Button>
        <Button disabled={busy} onClick={() => void run(async () => { const w = await restoreDefaultThemes(); notify({ kind: 'info', title: 'Themes', message: w.length ? `Restored: ${w.join(', ')}` : 'Nothing to restore.' }); })}>Restore default themes</Button>
        <Button variant={current === 'system' ? 'primary' : 'default'} onClick={() => setSetting('appearance.theme', current === 'system' ? active.id : 'system')}>{current === 'system' ? 'Following the OS' : 'Sync with OS'}</Button>
      </div>
      <div role="listbox" aria-label="Installed themes" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
        {themes.map((t) => {
          const on = current !== 'system' && active.id === t.id;
          const swatch = (t.file.ui?.['bg-editor'] ?? (t.type === 'dark' ? '#1e1f22' : '#ffffff'));
          return (
            <div key={t.id} role="option" aria-selected={on} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 8 }}>
              <span aria-hidden style={{ width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border-strong)', background: swatch, boxShadow: `inset -10px -10px 0 ${t.file.ui?.accent ?? 'var(--accent)'}` }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{t.name} <span className="st-unit">{t.type} · {t.id}{t.author ? ` · ${t.author}` : ''}</span></div>
                {t.description && <div className="st-note">{t.description}</div>}
              </div>
              <Button variant={on ? 'primary' : 'default'} disabled={on} onClick={() => setSetting('appearance.theme', t.id)}>{on ? 'Active' : 'Apply'}</Button>
              {t.dir && <Button onClick={() => openFile(`${t.dir}/theme.json`)}>Edit theme.json</Button>}
            </div>
          );
        })}
      </div>
      {problems.length > 0 && (
        <>
          <div className="st-title" style={{ marginTop: 12 }}>Problems</div>
          {problems.map((p) => <div key={p.folder} className="st-note" style={{ color: 'var(--error)' }}><b>{p.folder}</b>: {p.message}</div>)}
        </>
      )}
    </div>
  );
}
