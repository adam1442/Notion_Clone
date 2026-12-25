import { overlayDoc } from '@/ui/overlayDoc';
import { useMemo, useState } from 'react';
import { listActions } from '@/actions/registry';
import { KEYMAP_SCHEMES, type KeymapScheme } from '@/actions/types';
import { bindingsOf, exportKeymap, findConflicts, SCHEME_TITLES, useKeymap, type KeymapFile } from '@/actions/keymap/keymap';
import { formatKeybinding, normalizeBinding } from '@/actions/keys';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { VirtualList } from '@/ui/VirtualList';
import { KeyCapture } from '../SettingsForm';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = overlayDoc().createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function KeymapPage() {
  const scheme = useKeymap((s) => s.scheme);
  const overrides = useKeymap((s) => s.overrides);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [cap, setCap] = useState('');

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return listActions()
      .filter((a) => !!a.title)
      .map((a) => ({ id: a.id, title: a.title, category: a.category, keys: bindingsOf(a.id, scheme).map(formatKeybinding) }))
      .filter((r) => !t || `${r.title} ${r.id} ${r.category} ${r.keys.join(' ')}`.toLowerCase().includes(t))
      .sort((x, y) => x.category.localeCompare(y.category) || x.title.localeCompare(y.title));
  }, [q, scheme, overrides]); // eslint-disable-line react-hooks/exhaustive-deps
  const conflicts = useMemo(() => findConflicts(scheme), [scheme, overrides]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = sel ? rows.find((r) => r.id === sel) ?? { id: sel, title: sel, category: '', keys: [] as string[] } : null;
  const normalized = cap ? normalizeBinding(cap) : '';
  const clash = normalized ? listActions().filter((a) => a.id !== sel && bindingsOf(a.id, scheme).includes(normalized)) : [];
  const modified = sel ? !!overrides[scheme][sel] : false;

  return (
    <div>
      <div className="st-toolbar">
        <label>Keymap:&nbsp;</label>
        <Select aria-label="Keymap scheme" value={scheme} onChange={(v) => useKeymap.getState().setScheme(v as KeymapScheme)} options={KEYMAP_SCHEMES.map((s) => ({ value: s, label: SCHEME_TITLES[s] }))} />
        <input className="input" style={{ flex: 1, minWidth: 140 }} type="search" aria-label="Filter actions" placeholder="Search actions or shortcuts" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button onClick={() => download('kekenik-keymap.json', JSON.stringify(exportKeymap(), null, 2))}>Export</Button>
        <Button onClick={() => {
          const input = overlayDoc().createElement('input'); input.type = 'file'; input.accept = '.json';
          input.onchange = () => void input.files?.[0]?.text().then((t) => {
            try { const f = JSON.parse(t) as KeymapFile; if (f.version !== 1) throw new Error('Unsupported keymap file version'); useKeymap.getState().importFile(f); notify({ kind: 'success', title: 'Keymap imported' }); }
            catch (err) { notify({ kind: 'error', title: 'Import failed', message: err instanceof Error ? err.message : String(err) }); }
          });
          input.click();
        }}>Import</Button>
        <Button onClick={() => useKeymap.getState().resetAll()}>Reset scheme</Button>
      </div>
      {conflicts.length > 0 && <div className="st-note" role="status">⚠ {conflicts.length} conflicting shortcut{conflicts.length > 1 ? 's' : ''} in this scheme (e.g. {formatKeybinding(conflicts[0].binding)}: {conflicts[0].ids.slice(0, 2).join(', ')}).</div>}
      <div className="st-list" style={{ height: 280 }}>
        <VirtualList
          count={rows.length}
          rowHeight={26}
          ariaLabel="Actions"
          activeIndex={sel ? Math.max(0, rows.findIndex((r) => r.id === sel)) : undefined}
          onActiveIndexChange={(i) => { setSel(rows[i]?.id ?? null); setCap(''); }}
          renderRow={(i) => {
            const r = rows[i];
            return r ? (
              <div className="st-list-item" style={{ justifyContent: 'space-between', gap: 8 }} onClick={() => { setSel(r.id); setCap(''); }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.category && <span className="st-unit">{r.category} › </span>}{r.title}</span>
                <span className="st-unit">{r.keys.join('   ')}</span>
              </div>
            ) : null;
          }}
        />
      </div>
      {current && (
        <section className="st-section" aria-label="Shortcuts of the selected action">
          <h3 className="st-section-title">{current.title} <span className="st-unit">({current.id})</span></h3>
          <div className="st-toolbar">
            {bindingsOf(current.id, scheme).map((b) => (
              <span key={b} className="st-badge" style={{ fontSize: 12, padding: '2px 8px' }}>
                {formatKeybinding(b)} <button className="st-reset" style={{ opacity: 1, height: 16 }} aria-label={`Remove ${formatKeybinding(b)}`} onClick={() => useKeymap.getState().removeBinding(current.id, b)}>×</button>
              </span>
            ))}
            {bindingsOf(current.id, scheme).length === 0 && <span className="st-note">No shortcut</span>}
          </div>
          <div className="st-toolbar">
            <KeyCapture value={cap} onChange={setCap} />
            <Button variant="primary" disabled={!normalized} onClick={() => { useKeymap.getState().addBinding(current.id, normalized); setCap(''); }}>Add shortcut</Button>
            <Button disabled={!modified} onClick={() => useKeymap.getState().resetAction(current.id)}>Reset action</Button>
          </div>
          {clash.length > 0 && <div className="st-error" role="alert">Already used by: {clash.slice(0, 3).map((a) => a.title).join(', ')}{clash.length > 3 ? '…' : ''}. Adding creates a conflict.</div>}
          <div className="st-note">Click the field and press the keys (a chord is two strokes, e.g. Ctrl+K then Ctrl+C). Backspace clears. Changes apply immediately.</div>
        </section>
      )}
    </div>
  );
}
