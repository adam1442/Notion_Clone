import { useState } from 'react';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import {
  applyValues, BUILTIN_PRESETS, deleteUserPreset, exportDiagnosticsJson, importDiagnosticsJson, resetAllDiagnosticsSettings, saveUserPreset, userPresets,
} from '../presets';
import { Section } from './controls';

const download = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Settings ▸ Inspections & Diagnostics ▸ Presets. */
export function PresetsPage() {
  useSettings((s) => s.appValues);
  const [name, setName] = useState('');
  const [json, setJson] = useState('');
  const custom = userPresets();
  const apply = (label: string, values: Record<string, unknown>): void => {
    applyValues(values);
    notify({ kind: 'info', title: `Preset applied: ${label}`, timeoutMs: 2500 });
  };
  const doImport = (text: string): void => {
    try {
      notify({ kind: 'success', title: `Imported ${importDiagnosticsJson(text)} diagnostics settings`, timeoutMs: 3000 });
    } catch (err) {
      notify({ kind: 'error', title: 'Import failed', message: err instanceof Error ? err.message : String(err) });
    }
  };
  return (
    <div>
      <Section title="Built-in presets" note="Applying a preset replaces all diagnostics appearance settings (your custom presets are kept).">
        <div className="st-list">
          {BUILTIN_PRESETS.map((p) => (
            <div key={p.id} className="st-row">
              <span className="st-dot" />
              <div className="st-body">
                <div className="st-title">{p.name}</div>
                <div className="st-desc">{p.description}</div>
              </div>
              <span />
              <Button onClick={() => apply(p.name, p.values)}>Apply</Button>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Custom presets">
        <div className="st-toolbar">
          <Input aria-label="Preset name" placeholder="Preset name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button disabled={!name.trim()} onClick={() => { saveUserPreset(name.trim()); setName(''); }}>Save current as preset</Button>
        </div>
        {custom.length === 0 ? <div className="st-note">No custom presets yet.</div> : null}
        {custom.map((p) => (
          <div key={p.id} className="st-toolbar">
            <span>{p.name}</span>
            <span className="dx-spacer" />
            <Button onClick={() => apply(p.name, p.values)}>Apply</Button>
            <Button variant="ghost" onClick={() => deleteUserPreset(p.id)}>Delete</Button>
          </div>
        ))}
      </Section>
      <Section title="Export / import (JSON)">
        <div className="st-toolbar">
          <Button onClick={() => setJson(exportDiagnosticsJson())}>Export current</Button>
          <Button disabled={!json} onClick={() => download('kekenik-diagnostics-appearance.json', json)}>Download</Button>
          <Button disabled={!json.trim()} onClick={() => doImport(json)}>Import from text</Button>
          <label className="btn btn-default">
            Import file…
            <input type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(doImport); e.target.value = ''; }} />
          </label>
        </div>
        <textarea className="input st-area st-mono" rows={8} aria-label="Diagnostics appearance JSON" value={json} placeholder="Export fills this box; paste JSON here to import." onChange={(e) => setJson(e.target.value)} />
      </Section>
      <Section title="Reset">
        <Button onClick={() => { resetAllDiagnosticsSettings(); notify({ kind: 'info', title: 'Diagnostics appearance reset to defaults', timeoutMs: 2500 }); }}>Reset all diagnostics appearance settings</Button>
      </Section>
    </div>
  );
}
