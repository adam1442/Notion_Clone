import { useState } from 'react';
import { setSetting, useSetting } from '@/features/settings/api';
import '@/features/history/history.css';
import { ALL_STEPS, DEFAULT_PROFILES, STEP_META } from './profiles';
import type { CleanupProfile, CleanupStepId, Severity } from './types';
import { Dropdown } from '@/ui/Select';

/** Editable list of cleanup profiles (ordered steps + severity / diagnostics for the dotnet format style steps). */
export default function CleanupProfilesPage() {
  const raw = useSetting<CleanupProfile[]>('cleanup.profiles');
  const def = useSetting<string>('cleanup.defaultProfile');
  const profiles = Array.isArray(raw) && raw.length ? raw : DEFAULT_PROFILES;
  const [sel, setSel] = useState(profiles[0].id);
  const p = profiles.find((x) => x.id === sel) ?? profiles[0];
  const save = (list: CleanupProfile[]): void => void setSetting('cleanup.profiles', list);
  const patch = (c: Partial<CleanupProfile>): void => save(profiles.map((x) => (x.id === p.id ? { ...x, ...c } : x)));
  const move = (i: number, d: number): void => { const s = [...p.steps]; const j = i + d; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; patch({ steps: s }); };
  const add = (id: CleanupStepId): void => patch({ steps: [...p.steps, id] });
  const create = (copy: boolean): void => {
    const id = `p${Date.now().toString(36)}`;
    save([...profiles, { ...(copy ? p : { steps: ['trimWhitespace'] as CleanupStepId[], severity: 'warn' as Severity, diagnostics: '' }), id, name: copy ? `${p.name} (copy)` : 'New profile' }]);
    setSel(id);
  };
  const remove = (): void => { if (profiles.length < 2) return; const rest = profiles.filter((x) => x.id !== p.id); save(rest); setSel(rest[0].id); };
  const unused = ALL_STEPS.filter((s) => !p.steps.includes(s));
  return (
    <div className="kk-clean" style={{ maxHeight: 'none', padding: '4px 0 12px' }}>
      <div className="kk-hist-tools">
        <Dropdown value={p.id} onChange={(e) => setSel(e.target.value)} aria-label="Profile">{profiles.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === def ? ' (default)' : ''}</option>)}</Dropdown>
        <button onClick={() => create(false)}>New</button><button onClick={() => create(true)}>Duplicate</button>
        <button disabled={profiles.length < 2} onClick={remove}>Delete</button>
        <button disabled={p.id === def} onClick={() => void setSetting('cleanup.defaultProfile', p.id)}>Make default</button>
        <button onClick={() => { save(DEFAULT_PROFILES); void setSetting('cleanup.defaultProfile', 'standard'); setSel('standard'); }}>Reset all</button>
      </div>
      <label>Name <input type="text" value={p.name} onChange={(e) => patch({ name: e.target.value })} style={{ width: 260 }} /></label>
      <fieldset>
        <legend>Steps (run in this order)</legend>
        {p.steps.map((s, i) => (
          <div key={`${s}${i}`} className="kk-rec-row" title={STEP_META[s].hint}>
            <span className="grow">{i + 1}. {STEP_META[s].label}</span>
            <button disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button disabled={i === p.steps.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button onClick={() => patch({ steps: p.steps.filter((_, k) => k !== i) })} aria-label="Remove">✕</button>
          </div>
        ))}
        {unused.length > 0 && <Dropdown value="" onChange={(e) => e.target.value && add(e.target.value as CleanupStepId)} aria-label="Add step"><option value="">Add step…</option>{unused.map((s) => <option key={s} value={s}>{STEP_META[s].label}</option>)}</Dropdown>}
      </fieldset>
      <fieldset>
        <legend>dotnet format style / analyzers</legend>
        <label>Minimum severity <Dropdown value={p.severity} onChange={(e) => patch({ severity: e.target.value as Severity })}><option value="info">info</option><option value="warn">warn</option><option value="error">error</option></Dropdown></label>
        <label>--diagnostics <input type="text" value={p.diagnostics} placeholder="e.g. IDE0005 IDE0011" onChange={(e) => patch({ diagnostics: e.target.value })} style={{ width: 240 }} /></label>
        <div className="kk-hist-note">Empty = the diagnostic ids and severities from .editorconfig. “IDE0005” removes unnecessary usings.</div>
      </fieldset>
    </div>
  );
}
