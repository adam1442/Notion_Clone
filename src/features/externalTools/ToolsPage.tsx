import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { notify } from '@/state/notifications.store';
import { readText, writeText } from '@/platform/fsUtils';
import { useSetting } from '@/features/settings/api';
import { detectSuggestions, type Suggestion } from './detect';
import { editTool } from './ToolEditor';
import { KEY_APP, KEY_WORKSPACE, duplicateTool, listTools, newTool, removeTool, sanitize, upsertTool, type ExternalTool } from './model';
import { runTool } from './runner';
import './externalTools.css';

/** Settings ▸ Tools ▸ External Tools. */
export default function ToolsPage() {
  useSetting<unknown>(KEY_APP); useSetting<unknown>(KEY_WORKSPACE);
  const tools = listTools();
  const [sel, setSel] = useState<string>('');
  const [sugg, setSugg] = useState<Suggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = tools.find((t) => t.id === sel);

  const detect = async (): Promise<void> => { setBusy(true); try { setSugg(await detectSuggestions(tools)); } finally { setBusy(false); } };
  useEffect(() => { if (sugg) void detectSuggestions(tools).then(setSugg); /* refresh after adds */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tools.length]);

  const add = async (): Promise<void> => { const t = await editTool(newTool()); if (t) { upsertTool(t); setSel(t.id); } };
  const edit = async (): Promise<void> => { if (!cur) return; const t = await editTool(cur); if (t) upsertTool(t, cur.scope); };
  const doExport = async (): Promise<void> => {
    const to = await platform().dialog.saveAs({ defaultPath: 'external-tools.json' });
    if (!to) return;
    await writeText(platform().fs, to, JSON.stringify(tools.map(({ scope: _s, ...rest }) => rest), null, 2));
    notify({ kind: 'success', title: 'External tools exported', message: to, timeoutMs: 2500 });
  };
  const doImport = async (): Promise<void> => {
    const from = await platform().dialog.pickFile({ title: 'Import external tools', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!from) return;
    try {
      const items = sanitize(JSON.parse(await readText(platform().fs, from)), 'app');
      if (!items.length) return void notify({ kind: 'warning', title: 'Nothing to import', message: 'The file contains no valid tool definitions.' });
      for (const t of items) upsertTool(newTool(t));
      notify({ kind: 'success', title: `Imported ${items.length} tool(s)`, timeoutMs: 2500 });
    } catch (e) { notify({ kind: 'error', title: 'Import failed', message: e instanceof Error ? e.message : String(e) }); }
  };

  return (
    <div className="kk-xt-page">
      <div className="kk-xt-bar">
        <Button onClick={() => void add()}>Add…</Button>
        <Button disabled={!cur} onClick={() => void edit()}>Edit…</Button>
        <Button disabled={!cur} onClick={() => cur && duplicateTool(cur)}>Duplicate</Button>
        <Button disabled={!cur} onClick={() => cur && removeTool(cur)}>Delete</Button>
        <Button disabled={!cur} onClick={() => cur && void runTool(cur)}>Run</Button>
        <span className="kk-xt-spacer" />
        <Button onClick={() => void doImport()}>Import…</Button>
        <Button disabled={!tools.length} onClick={() => void doExport()}>Export…</Button>
      </div>
      <table className="kk-xt-table">
        <thead><tr><th>Name</th><th>Program</th><th>Arguments</th><th>Output</th><th>Scope</th></tr></thead>
        <tbody>
          {tools.map((t: ExternalTool) => (
            <tr key={t.id} className={t.id === sel ? 'sel' : ''} onClick={() => setSel(t.id)} onDoubleClick={() => void edit()}>
              <td>{t.name}</td><td dir="ltr">{t.program}</td><td dir="ltr">{t.args}</td><td>{t.output}</td><td>{t.scope}</td>
            </tr>
          ))}
          {!tools.length && <tr><td colSpan={5} className="kk-xt-empty">No external tools yet. Add one, or detect installed tools below.</td></tr>}
        </tbody>
      </table>
      <h4>Detected tools</h4>
      <div className="kk-xt-bar"><Button disabled={busy} onClick={() => void detect()}>{busy ? 'Detecting…' : sugg ? 'Detect again' : 'Detect installed tools'}</Button><small>Windows Terminal, Explorer, VS Code, Visual Studio, Snoop, ILSpy, dotPeek, WinMerge, Beyond Compare, KDiff3, PowerShell, Notepad++</small></div>
      {sugg && !sugg.length && <small>Nothing new was found (already added, or not installed / not on PATH).</small>}
      {sugg?.map((s) => (
        <div key={s.key} className="kk-xt-sugg"><b>{s.name}</b><span dir="ltr">{s.program}</span><Button onClick={() => { upsertTool(s.tool); setSugg((x) => x?.filter((y) => y.key !== s.key) ?? null); }}>Add</Button></div>
      ))}
    </div>
  );
}
