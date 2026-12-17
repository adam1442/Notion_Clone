import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { useDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { patchBlob, readLayer, useDiagConfig } from '../config';
import { ecSeverityOf, readDiagnosticSeverities, type EcSeverity } from '../editorconfig';
import { useCodeRequest } from '../requests';
import { OVERRIDE_LABELS, SETTING_KEYS as K, type Override } from '../types';
import { EditorConfigDialog } from './EditorConfigDialog';
import { GroupsEditor } from './GroupsEditor';
import { Section } from './controls';

interface Row { code: string; source: string; sample: string; count: number; sev: number }
const SEV_LABEL: Record<number, string> = { 1: 'Error', 2: 'Warning', 3: 'Suggestion', 4: 'Hint' };
const OPTIONS = (Object.keys(OVERRIDE_LABELS) as Override[]).map((o) => ({ value: o, label: OVERRIDE_LABELS[o] }));
const MAX_ROWS = 300;

/** Codes seen in the current session, aggregated from the raw store (never mutated). */
function useSeenCodes(): Row[] {
  const files = useDiagnostics((s) => s.files);
  return useMemo(() => {
    const map = new Map<string, Row>();
    for (const f of Object.values(files)) {
      for (const d of f.items) {
        if (d.code === undefined || d.code === '') continue;
        const code = String(d.code).toUpperCase();
        const hit = map.get(code);
        if (hit) hit.count++;
        else map.set(code, { code, source: d.source ?? '', sample: typeof d.message === 'string' ? d.message : d.message.value, count: 1, sev: d.severity ?? 1 });
      }
    }
    return [...map.values()];
  }, [files]);
}

/** Settings ▸ Inspections & Diagnostics ▸ Severity by Code & Groups. */
export function CodesPage() {
  const cfg = useDiagConfig();
  const seen = useSeenCodes();
  const root = useWorkspace((s) => s.root);
  const req = useCodeRequest();
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState<string[]>([]);
  const [newCode, setNewCode] = useState('');
  const [ec, setEc] = useState<Record<string, string>>({});
  const [dlg, setDlg] = useState<{ code: string; sev: EcSeverity } | null>(null);

  useEffect(() => {
    if (!root) return setEc({});
    let alive = true;
    void platform().fs.readBytes(`${root.replace(/\/$/, '')}/.editorconfig`).then((b) => { if (alive) setEc(readDiagnosticSeverities(new TextDecoder().decode(b))); }, () => { if (alive) setEc({}); });
    return () => { alive = false; };
  }, [root]);

  // One-shot request from the lightbulb (“Edit in settings…” / “Write severity to .editorconfig…”).
  useEffect(() => {
    if (!req.code) return;
    const code = req.code.toUpperCase();
    setManual((m) => (m.includes(code) ? m : [...m, code]));
    setQuery(code);
    if (req.editorconfig) setDlg({ code, sev: ecSeverityOf(req.editorconfig) });
    req.clear();
  }, [req]);

  const wsBlob = readLayer(K.overrides, 'workspace') as Record<string, Override> | undefined;
  const rows = useMemo(() => {
    const by = new Map<string, Row>(seen.map((r) => [r.code, r]));
    for (const code of [...Object.keys(cfg.overrides), ...manual, ...Object.keys(ec)]) if (!by.has(code)) by.set(code, { code, source: '', sample: '', count: 0, sev: 0 });
    const q = query.trim().toLowerCase();
    return [...by.values()].filter((r) => !q || r.code.toLowerCase().includes(q) || r.source.toLowerCase().includes(q) || r.sample.toLowerCase().includes(q)).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  }, [seen, cfg.overrides, manual, ec, query]);

  const scopeOf = (code: string): 'app' | 'workspace' => (wsBlob && code in wsBlob ? 'workspace' : 'app');
  const write = (code: string, value: Override, layer: 'app' | 'workspace'): void => {
    patchBlob(K.overrides, code, undefined, 'app');
    patchBlob(K.overrides, code, undefined, 'workspace');
    if (value !== 'default') patchBlob(K.overrides, code, value, layer);
  };

  return (
    <div>
      <Section title="Severity by diagnostic code" note="Client-side presentation overrides: instant and reversible, they never change compiler or analyzer behavior. Use “.editorconfig…” to change the real severity.">
        <div className="st-toolbar">
          <Input aria-label="Search codes" placeholder="Search code, source or message…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Input aria-label="Add code" placeholder="Add code, e.g. CS8618" value={newCode} onChange={(e) => setNewCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newCode.trim()) { setManual((m) => [...m, newCode.trim().toUpperCase()]); setNewCode(''); } }} />
          <Button disabled={!newCode.trim()} onClick={() => { setManual((m) => [...m, newCode.trim().toUpperCase()]); setNewCode(''); }}>Add</Button>
        </div>
        <div className="dx-table-wrap">
          <table className="st-table">
            <thead>
              <tr><th>Code</th><th>Source</th><th>Default</th><th>Seen</th><th>Override</th><th>Scope</th><th>.editorconfig</th><th /></tr>
            </thead>
            <tbody>
              {rows.slice(0, MAX_ROWS).map((r) => {
                const ov = cfg.overrides[r.code] ?? 'default';
                const scope = scopeOf(r.code);
                return (
                  <tr key={r.code} title={r.sample}>
                    <td className="dx-code">{r.code}</td>
                    <td>{r.source || '—'}</td>
                    <td>{SEV_LABEL[r.sev] ?? '—'}</td>
                    <td>{r.count || '—'}</td>
                    <td><Select aria-label={`${r.code} override`} value={ov} options={OPTIONS} onChange={(v) => write(r.code, v as Override, scope)} /></td>
                    <td><Select aria-label={`${r.code} scope`} value={scope} disabled={!root || ov === 'default'} options={[{ value: 'app', label: 'App' }, { value: 'workspace', label: 'Workspace' }]} onChange={(v) => write(r.code, ov, v === 'workspace' ? 'workspace' : 'app')} /></td>
                    <td>{ec[r.code] ?? '—'}</td>
                    <td>
                      <Button variant="ghost" disabled={ov === 'default'} onClick={() => write(r.code, 'default', scope)}>Reset</Button>
                      <Button variant="ghost" onClick={() => setDlg({ code: r.code, sev: ecSeverityOf(ov) })}>.editorconfig…</Button>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <tr><td colSpan={8} className="st-note">No diagnostic codes seen in this session yet. Add a code manually above.</td></tr> : null}
            </tbody>
          </table>
        </div>
        {rows.length > MAX_ROWS ? <div className="st-note">Showing {MAX_ROWS} of {rows.length} — narrow the search.</div> : null}
      </Section>
      <GroupsEditor />
      {dlg ? <EditorConfigDialog code={dlg.code} initial={dlg.sev} onClose={() => setDlg(null)} onWritten={(t) => setEc(readDiagnosticSeverities(t))} /> : null}
    </div>
  );
}
