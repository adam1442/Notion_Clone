import { useCallback, useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { debounce } from '@/core/async';
import { docEvents } from '@/features/editor/service/documents';
import { notify } from '@/state/notifications.store';
import { dirname, join, normalizeKey } from '@/platform/path';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { confirmDialog } from '../dialogs';
import { EditorService } from '@/features/editor/service/EditorService';
import { moveJsonProperty, parseJsonc, removeJsonProperty, renameJsonProperty, scanJson, setJsonProperty } from '../launch/jsonEdit';
import { readFileText, writeFileText } from '../msbuildxml/io';
import { reloadProject } from '../projectStore';
import { usePropsEditor } from './store';

interface Profile { commandName?: string; executablePath?: string; commandLineArgs?: string; workingDirectory?: string; environmentVariables?: Record<string, string>; applicationUrl?: string; launchBrowser?: boolean; launchUrl?: string; dotnetRunMessages?: boolean; hotReloadEnabled?: boolean }
const BOOLS = [{ value: '', label: '(not set)' }, { value: 'true', label: 'true' }, { value: 'false', label: 'false' }];
const TEMPLATE = '{\n  "profiles": {\n    "Default": {\n      "commandName": "Project"\n    }\n  }\n}\n';

export function LaunchPage() {
  const path = usePropsEditor((s) => s.path) as string;
  const file = join(dirname(path), 'Properties', 'launchSettings.json');
  const [text, setText] = useState<string | null | undefined>(undefined);
  const [sel, setSel] = useState('');
  const [raw, setRaw] = useState(false);
  const [rawText, setRawText] = useState('');
  const [newName, setNewName] = useState('');
  const [envKey, setEnvKey] = useState('');
  const [envVal, setEnvVal] = useState('');

  const load = useCallback(async (): Promise<void> => {
    try { setText((await readFileText(file)).text); } catch { setText(null); }
  }, [file]);
  useEffect(() => { setText(undefined); void load(); }, [load]);
  useEffect(() => {
    const key = normalizeKey(file);
    const re = debounce(() => void load(), 400);
    return docEvents.contentChanged.event((d) => { if (d.key === key) re(); });
  }, [file, load]);
  useEffect(() => { if (raw && typeof text === 'string') setRawText(text); }, [raw, text]);

  const profiles = useMemo(() => {
    const v = typeof text === 'string' ? (parseJsonc(text) as { profiles?: Record<string, Profile> } | undefined) : undefined;
    return Object.entries(v?.profiles ?? {});
  }, [text]);
  const names = profiles.map(([n]) => n);
  const current = names.includes(sel) ? sel : (names[0] ?? '');
  const prof: Profile = profiles.find(([n]) => n === current)?.[1] ?? {};
  const iis = /^iis/i.test(prof.commandName ?? '');

  const write = async (fn: (t: string) => string, label = 'Edit launch profile'): Promise<boolean> => {
    let cur: string;
    try { cur = (await readFileText(file)).text; } catch { return false; }
    const next = fn(cur);
    if (next === cur) return true;
    if (scanJson(next).errors.length && !scanJson(cur).errors.length) { notify({ kind: 'error', title: 'launchSettings.json', message: 'The edit would produce invalid JSON; use the raw view.' }); return false; }
    const err = await writeFileText(file, next, label);
    if (err) { notify({ kind: 'error', title: 'launchSettings.json', message: err }); return false; }
    await load();
    void reloadProject(path).catch(() => undefined);
    return true;
  };
  const setField = (key: string, v: string): void => void write((t) => (v === '' ? removeJsonProperty(t, ['profiles', current, key]) : setJsonProperty(t, ['profiles', current, key], v)));
  const setBool = (key: string, v: string): void => void write((t) => (v === '' ? removeJsonProperty(t, ['profiles', current, key]) : setJsonProperty(t, ['profiles', current, key], v === 'true')));
  const text1 = (key: keyof Profile, label: string, hint?: string): React.ReactNode => (
    <div className="mp-field" key={key}>
      <label className="mp-label">{label}</label>
      <div className="mp-control"><Input key={`${current}:${key}:${String(prof[key] ?? '')}`} defaultValue={String(prof[key] ?? '')} disabled={iis} onBlur={(e) => { if (e.target.value !== String(prof[key] ?? '')) setField(key, e.target.value); }} /><div className="mp-meta"><span className="mp-hint">{hint ?? ''}</span></div></div>
    </div>
  );
  const bool1 = (key: keyof Profile, label: string): React.ReactNode => (
    <div className="mp-field" key={key}><label className="mp-label">{label}</label><div className="mp-control"><Select value={prof[key] === undefined ? '' : String(prof[key])} disabled={iis} onChange={(v) => setBool(key, v)} options={BOOLS} /></div></div>
  );

  if (text === undefined) return <div className="mp-empty">Loading…</div>;
  if (text === null) {
    return (
      <div className="mp-empty">
        <p>This project has no Properties/launchSettings.json.</p>
        <Button variant="primary" onClick={() => void (async () => { await platform().fs.mkdir(dirname(file), true); await platform().fs.writeBytes(file, new TextEncoder().encode(TEMPLATE)); await load(); void reloadProject(path).catch(() => undefined); })()}>Create launchSettings.json</Button>
      </div>
    );
  }
  const bad = scanJson(text).errors[0];
  return (
    <div>
      <div className="mp-actions">
        <Button onClick={() => setRaw(!raw)}>{raw ? 'Form view' : 'Raw JSON'}</Button>
        <Button onClick={() => void EditorService.openFile(file)}>Open in editor</Button>
        {bad && <span className="mp-badge" data-src="conditional">JSON problem: {bad.message}</span>}
      </div>
      {raw ? (
        <div>
          <textarea className="mp-raw" value={rawText} spellCheck={false} onChange={(e) => setRawText(e.target.value)} />
          <div className="mp-actions">
            <Button variant="primary" disabled={rawText === text || scanJson(rawText).errors.length > 0} onClick={() => void write(() => rawText, 'Edit launchSettings.json')}>Apply raw JSON</Button>
            {scanJson(rawText).errors[0] && <span className="mp-hint">{scanJson(rawText).errors[0].message}</span>}
          </div>
        </div>
      ) : (
        <div className="mp-split">
          <div>
            <div className="mp-list">{names.map((n) => <button key={n} type="button" data-on={n === current} onClick={() => setSel(n)}>{n}</button>)}</div>
            <div className="mp-actions">
              <Input placeholder="New profile name" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ width: 130 }} />
              <Button disabled={!newName.trim() || names.includes(newName.trim())} onClick={() => { const n = newName.trim(); setNewName(''); setSel(n); void write((t) => setJsonProperty(t, ['profiles', n], { commandName: 'Project' }), 'Add launch profile'); }}>Add</Button>
            </div>
            <div className="mp-actions">
              <Button disabled={!current} onClick={() => { let n = `${current} (2)`; for (let i = 3; names.includes(n); i++) n = `${current} (${i})`; const copy = n; void write((t) => setJsonProperty(t, ['profiles', copy], prof), 'Duplicate launch profile').then(() => setSel(copy)); }}>Duplicate</Button>
              <Button disabled={!current} onClick={() => void write((t) => moveJsonProperty(t, ['profiles'], current, -1), 'Reorder launch profiles')}>↑</Button>
              <Button disabled={!current} onClick={() => void write((t) => moveJsonProperty(t, ['profiles'], current, 1), 'Reorder launch profiles')}>↓</Button>
              <Button disabled={!current} onClick={() => void (async () => { if (await confirmDialog({ title: 'Remove profile', message: `Remove the launch profile “${current}”?`, confirmLabel: 'Remove' })) await write((t) => removeJsonProperty(t, ['profiles', current]), 'Remove launch profile'); })()}>Remove</Button>
            </div>
          </div>
          {current && (
            <div className="mp-detail">
              <div className="mp-field"><label className="mp-label">Profile name</label><div className="mp-control"><Input key={current} defaultValue={current} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== current && !names.includes(n)) { setSel(n); void write((t) => renameJsonProperty(t, ['profiles', current], n), 'Rename launch profile'); } }} /></div></div>
              <div className="mp-field"><label className="mp-label">Command</label><div className="mp-control"><Select value={prof.commandName ?? ''} disabled={iis} onChange={(v) => setField('commandName', v)} options={[{ value: '', label: '(not set)' }, { value: 'Project', label: 'Project' }, { value: 'Executable', label: 'Executable' }, ...(iis ? [{ value: prof.commandName as string, label: `${prof.commandName} (read-only)` }] : [])]} />{iis && <div className="mp-hint">IIS-based profiles are shown read-only; they are not started by this IDE.</div>}</div></div>
              {prof.commandName === 'Executable' && text1('executablePath', 'Executable path')}
              {text1('commandLineArgs', 'Command line arguments')}
              {text1('workingDirectory', 'Working directory')}
              {text1('applicationUrl', 'Application URL', 'Semicolon-separated, e.g. https://localhost:7001;http://localhost:5001')}
              {bool1('launchBrowser', 'Launch browser')}
              {text1('launchUrl', 'Launch URL')}
              {bool1('dotnetRunMessages', 'dotnet run messages')}
              {bool1('hotReloadEnabled', 'Hot reload')}
              <h3>Environment variables</h3>
              <table className="mp-table"><tbody>
                {Object.entries(prof.environmentVariables ?? {}).map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ width: '40%' }}>{k}</td>
                    <td><Input key={`${k}:${v}`} defaultValue={v} disabled={iis} onBlur={(e) => { if (e.target.value !== v) void write((t) => setJsonProperty(t, ['profiles', current, 'environmentVariables', k], e.target.value), 'Edit environment variable'); }} /></td>
                    <td style={{ width: 80 }}><Button disabled={iis} onClick={() => void write((t) => removeJsonProperty(t, ['profiles', current, 'environmentVariables', k]), 'Remove environment variable')}>Remove</Button></td>
                  </tr>
                ))}
              </tbody></table>
              <div className="mp-actions">
                <Input list="mp-env" placeholder="NAME" value={envKey} onChange={(e) => setEnvKey(e.target.value)} style={{ width: 200 }} />
                <datalist id="mp-env"><option value="ASPNETCORE_ENVIRONMENT" /><option value="DOTNET_ENVIRONMENT" /><option value="ASPNETCORE_URLS" /></datalist>
                <Input placeholder="value" value={envVal} onChange={(e) => setEnvVal(e.target.value)} style={{ width: 200 }} />
                <Button disabled={!envKey.trim() || iis} onClick={() => { const k = envKey.trim(); const v = envVal; setEnvKey(''); setEnvVal(''); void write((t) => setJsonProperty(t, ['profiles', current, 'environmentVariables', k], v), 'Add environment variable'); }}>Add variable</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
