import { useMemo, useState } from 'react';
import { CHORD_TIMEOUT_MS, useChordStatus } from '@/actions/hotkeys';
import { eventToKey, normalizeBinding } from '@/actions/keys';
import { SCHEME_TITLES, baseBindings, bindingsOf, exportKeymap, findConflicts, getKeymapIndex, useKeymap } from '@/actions/keymap/keymap';
import { listActions } from '@/actions/registry';
import { KEYMAP_SCHEMES, type KeymapScheme } from '@/actions/types';

function fire(init: KeyboardEventInit): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
}

/** Persian layout: `key` is a Persian letter but `code` still names the physical key — the dispatcher must match on `code`. */
const SIMULATIONS: Array<{ label: string; seq: KeyboardEventInit[] }> = [
  { label: 'Persian layout: Ctrl+Shift+N (Go to File)', seq: [{ code: 'KeyN', key: 'ی', ctrlKey: true, shiftKey: true }] },
  { label: 'Persian layout: Ctrl+Shift+A (Find Action)', seq: [{ code: 'KeyA', key: 'ش', ctrlKey: true, shiftKey: true }] },
  { label: 'Persian layout: Ctrl+E (Recent Files)', seq: [{ code: 'KeyE', key: 'ث', ctrlKey: true }] },
  { label: 'Chord Ctrl+K S (VS Code Save All; switch scheme first)', seq: [{ code: 'KeyK', key: 'ن', ctrlKey: true }, { code: 'KeyS', key: 'س' }] },
];

export default function KeymapDev() {
  const scheme = useKeymap((s) => s.scheme);
  const overrides = useKeymap((s) => s.overrides);
  const chord = useChordStatus((s) => s.pending);
  const [last, setLast] = useState('');
  const [filter, setFilter] = useState('');
  const [bind, setBind] = useState({ id: '', key: '' });
  const [json, setJson] = useState('');
  const conflicts = useMemo(() => findConflicts(scheme), [scheme, overrides]);
  const allConflicts = useMemo(() => KEYMAP_SCHEMES.map((s) => [s, findConflicts(s)] as const), [overrides]);
  const actions = useMemo(() => listActions().filter((a) => !filter || `${a.id} ${a.title}`.toLowerCase().includes(filter.toLowerCase())).sort((a, b) => a.id.localeCompare(b.id)), [filter, scheme, overrides]);

  const onKey = (e: React.KeyboardEvent): void => {
    const k = eventToKey(e.nativeEvent);
    const hits = k ? (getKeymapIndex().byFirst.get(k) ?? []).map((b) => `${b.id} [${b.seq.join(' ')}]`) : [];
    setLast(`code=${e.code}  key=${e.key}  → ${k ?? '(modifier)'}  → ${hits.join(', ') || 'no action'}`);
  };

  return (
    <div style={{ padding: 20, overflow: 'auto', height: '100vh', background: 'var(--bg-canvas)', color: 'var(--text)', fontSize: 13 }}>
      <h2>Keymap dev panel</h2>
      <p><a href="#/">← back</a> · <a href="#/dev/search">search dev</a></p>
      <p>Scheme: {KEYMAP_SCHEMES.map((s: KeymapScheme) => <label key={s} style={{ marginRight: 12 }}><input type="radio" checked={scheme === s} onChange={() => useKeymap.getState().setScheme(s)} /> {SCHEME_TITLES[s]}</label>)}</p>
      <h3>Key tester</h3>
      <input className="fw-input" style={{ maxWidth: 480 }} placeholder="focus here and press keys (shows code / key / action)" onKeyDown={onKey} readOnly />
      <pre>{last || '—'}</pre>
      <h3>Simulated Persian layout / chords (dispatches real keydown events; chord timeout {CHORD_TIMEOUT_MS} ms)</h3>
      {SIMULATIONS.map((s) => <div key={s.label}><button className="fi-btn" onClick={() => s.seq.forEach((e, i) => setTimeout(() => fire(e), i * 300))}>{s.label}</button></div>)}
      <p>Chord state: {chord ? `waiting after ${chord}` : 'idle'}</p>
      <h3>Conflicts</h3>
      {allConflicts.map(([s, c]) => <div key={s}><b>{SCHEME_TITLES[s]}</b>: {c.length === 0 ? 'none' : c.map((x) => `${x.binding} (${x.kind}: ${x.ids.join(', ')})`).join(' · ')}</div>)}
      <p style={{ color: 'var(--text-2)' }}>Active scheme conflicts: {conflicts.length}</p>
      <h3>Overrides (diff, persisted as keymap.overrides)</h3>
      <input className="fi-mini wide" placeholder="action id" value={bind.id} onChange={(e) => setBind({ ...bind, id: e.target.value })} /> <input className="fi-mini" placeholder="Ctrl+Alt+K or Ctrl+K Ctrl+X" value={bind.key} onChange={(e) => setBind({ ...bind, key: e.target.value })} />
      <button className="fi-btn" onClick={() => useKeymap.getState().addBinding(bind.id, bind.key)}>Add</button> <button className="fi-btn" onClick={() => useKeymap.getState().removeBinding(bind.id, bind.key)}>Remove</button> <button className="fi-btn" onClick={() => useKeymap.getState().resetAction(bind.id)}>Reset action</button> <button className="fi-btn" onClick={() => useKeymap.getState().resetAll()}>Reset all</button>
      <pre>{JSON.stringify(overrides[scheme], null, 1)}</pre>
      <button className="fi-btn" onClick={() => setJson(JSON.stringify(exportKeymap(), null, 1))}>Export</button> <button className="fi-btn" onClick={() => { try { useKeymap.getState().importFile(JSON.parse(json)); } catch { setJson('Invalid JSON'); } }}>Import</button>
      <textarea style={{ display: 'block', width: 480, height: 80 }} value={json} onChange={(e) => setJson(e.target.value)} />
      <h3>Actions ({actions.length})</h3>
      <input className="fw-input" placeholder="filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <table cellPadding={3}><thead><tr><th align="left">id</th><th align="left">title</th><th align="left">bindings ({SCHEME_TITLES[scheme]})</th><th align="left">base</th></tr></thead>
        <tbody>{actions.map((a) => <tr key={a.id}><td>{a.id}</td><td>{a.title}</td><td>{bindingsOf(a.id).join(' | ') || '—'}</td><td style={{ color: 'var(--text-2)' }}>{baseBindings(a.id, scheme).map(normalizeBinding).join(' | ')}</td></tr>)}</tbody></table>
    </div>
  );
}
