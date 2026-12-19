import { useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { setSetting, useSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { BUILTIN_TEMPLATES, SAMPLE_USER_TEMPLATES, parseUserTemplates, renderExample, type PostfixTemplate } from './templates';
import './postfix.css';
import { Dropdown } from '@/ui/Select';

interface Row { key: string; description: string; template: string; applicableWhen: string }
const toRows = (raw: unknown): Row[] => (Array.isArray(raw) ? raw : []).map((r: Partial<Row>) => ({ key: String(r.key ?? ''), description: String(r.description ?? ''), template: String(r.template ?? ''), applicableWhen: String(r.applicableWhen ?? 'any') }));

/** Custom panel of Settings ▸ Editor ▸ Postfix Templates (the generated rows below hold the simple toggles and the raw JSON). */
export default function PostfixSettings() {
  const disabled = useSetting<string[]>('postfix.disabledBuiltIns');
  const stored = useSetting<unknown>('postfix.userTemplates');
  const rows = useMemo(() => toRows(stored), [stored]);
  const [sample, setSample] = useState('orders.Where(o => o.Paid)');
  const [io, setIo] = useState('');
  const save = (next: Row[]): void => void setSetting('postfix.userTemplates', next);
  const patch = (i: number, p: Partial<Row>): void => save(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const errors = useMemo(() => parseUserTemplates(rows).errors, [rows]);
  const toggle = (t: PostfixTemplate, on: boolean): void => void setSetting('postfix.disabledBuiltIns', on ? disabled.filter((k) => k !== t.key) : [...new Set([...disabled, t.key])]);
  const exampleOf = (t: Pick<PostfixTemplate, 'template' | 'special'>): string => renderExample(t, sample.trim() || 'expr');

  const doImport = (replace: boolean): void => {
    const { items, errors: errs } = parseUserTemplates(io);
    if (errs.length && items.length === 0) { notify({ kind: 'error', title: 'Import failed', message: errs.slice(0, 3).join('\n') }); return; }
    const merged = replace ? items : [...rows.filter((r) => !items.some((i) => i.key === r.key)), ...items];
    save(merged.map((m) => ({ key: m.key, description: m.description, template: m.template, applicableWhen: m.applicableWhen })));
    notify({ kind: errs.length ? 'warning' : 'success', title: `Imported ${items.length} template(s)`, message: errs.slice(0, 3).join('\n') || undefined, timeoutMs: 3000 });
  };
  const doExport = (): void => {
    const json = JSON.stringify(rows, null, 2);
    setIo(json);
    void navigator.clipboard?.writeText(json).then(() => notify({ kind: 'success', title: 'Templates copied to clipboard', timeoutMs: 1800 }), () => undefined);
  };
  const reset = (): void => { void setSetting('postfix.disabledBuiltIns', []); save([]); notify({ kind: 'info', title: 'Postfix templates reset', timeoutMs: 1800 }); };
  const selfTest = (): void => void import('./selfTests').then((m) => {
    const r = m.runPostfixSelfTests();
    notify({ kind: r.failed.length ? 'error' : 'success', title: `Postfix self-tests: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 4).join('\n') || undefined });
  });

  return (
    <div className="kk-pf">
      <div className="kk-pf-bar">
        <label>Example expression <input value={sample} onChange={(e) => setSample(e.target.value)} style={{ width: 260 }} dir="ltr" /></label>
        <Button onClick={reset}>Reset to defaults</Button>
        <Button onClick={selfTest}>Run self-tests</Button>
      </div>
      <h4>Built-in templates</h4>
      <div>
        {BUILTIN_TEMPLATES.map((t) => (
          <div className="kk-pf-row" key={t.key}>
            <Checkbox checked={!disabled.includes(t.key)} onChange={(v) => toggle(t, v)} label="" />
            <code>.{t.key}</code>
            <span>{t.description}<br /><small>applies to: {t.applicableWhen}</small></span>
            <pre>{exampleOf(t)}</pre>
          </div>
        ))}
      </div>
      <h4>User templates</h4>
      {rows.map((r, i) => {
        const live = exampleOf({ template: r.template, special: undefined });
        return (
          <div className="kk-pf-user" key={i}>
            <input value={r.key} placeholder="key" onChange={(e) => patch(i, { key: e.target.value })} dir="ltr" aria-label="Template key" />
            <input value={r.description} placeholder="description" onChange={(e) => patch(i, { description: e.target.value })} aria-label="Description" />
            <Dropdown value={r.applicableWhen} onChange={(e) => patch(i, { applicableWhen: e.target.value })} aria-label="Applicable when">
              {['any', 'bool', 'enumerable', 'nullable'].map((a) => <option key={a} value={a}>{a}</option>)}
            </Dropdown>
            <Button onClick={() => save(rows.filter((_, k) => k !== i))} title="Delete template">✕</Button>
            <textarea value={r.template} placeholder={'if ($EXPR$ == null)\n{\n\t$END$\n}'} onChange={(e) => patch(i, { template: e.target.value })} dir="ltr" spellCheck={false} aria-label="Template body" />
            <pre>{r.template.includes('$EXPR$') ? live : 'Template must contain $EXPR$'}</pre>
          </div>
        );
      })}
      <div className="kk-pf-bar">
        <Button onClick={() => save([...rows, { key: '', description: '', template: '$EXPR$', applicableWhen: 'any' }])}>Add template</Button>
        <Button onClick={() => { setIo(JSON.stringify(SAMPLE_USER_TEMPLATES, null, 2)); }}>Show sample JSON</Button>
      </div>
      {errors.length > 0 && <div className="kk-pf-err">{errors.map((e) => <div key={e}>{e}</div>)}</div>}
      <h4>Import / export</h4>
      <textarea value={io} onChange={(e) => setIo(e.target.value)} rows={6} dir="ltr" spellCheck={false} placeholder="Paste a JSON array here to import, or press Export." aria-label="Import / export JSON" />
      <div className="kk-pf-bar">
        <Button onClick={() => doImport(false)}>Import (merge)</Button>
        <Button onClick={() => doImport(true)}>Import (replace)</Button>
        <Button onClick={doExport}>Export (copy)</Button>
      </div>
    </div>
  );
}
