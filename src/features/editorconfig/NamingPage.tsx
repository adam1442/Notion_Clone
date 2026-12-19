import { useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { promptText } from './ecDialogs';
import type { EcSection } from './ecModel';
import {
  NAMING_ACCESS, NAMING_CAPS, NAMING_KINDS, NAMING_MODIFIERS, NAMING_SEVERITIES, STARTER_RULES, exampleName, readNaming, removeRule, removeStyle, removeSymbols, renderRule, splitList, validateNaming,
  writeRule, writeStyle, writeSymbols, type NamingStyle, type NamingSymbols,
} from './ecNaming';

interface Props { sec: EcSection | undefined; glob: string | null; apply(fn: (t: string) => string): void }

function Multi({ all, value, onChange }: { all: readonly string[]; value: string; onChange(v: string): void }) {
  const cur = splitList(value);
  return (
    <div className="ec-flags">
      {all.map((a) => (
        <button key={a} type="button" className={`ec-chip${cur.includes(a) ? ' on' : ''}`} onClick={() => onChange((cur.includes(a) ? cur.filter((c) => c !== a) : [...cur, a]).join(', '))}>{a}</button>
      ))}
    </div>
  );
}

const nameCheck = (v: string): string | null => (/^[A-Za-z0-9_]+$/.test(v) ? null : 'Use letters, digits and “_” only');

/** Table editor for dotnet_naming_rule / _symbols / _style with validation and a generated-rule preview. */
export default function NamingPage({ sec, glob, apply }: Props) {
  const model = useMemo(() => readNaming(sec), [sec]);
  const issues = useMemo(() => validateNaming(model), [model]);
  const [selected, setSelected] = useState<string | null>(null);
  const sel = model.rules.find((r) => r.name === selected) ?? model.rules[0];
  if (glob === null) return <div className="ec-empty">Select or add a section (for example <code>[*.cs]</code>) to edit naming rules.</div>;

  const symOptions = [{ value: '', label: '(choose)' }, ...model.symbols.map((s) => ({ value: s.name, label: s.name }))];
  const styOptions = [{ value: '', label: '(choose)' }, ...model.styles.map((s) => ({ value: s.name, label: s.name }))];
  const w = (fn: (t: string) => string): void => apply(fn);

  const addRule = async (): Promise<void> => {
    const taken = new Set(model.rules.map((r) => r.name));
    const name = await promptText({ title: 'New naming rule', label: 'Rule name', ok: 'Add', validate: (v) => nameCheck(v) ?? (taken.has(v) ? 'A rule with this name exists' : null) });
    if (!name) return;
    w((t) => writeRule(writeStyle(writeSymbols(t, glob, { name: `${name}_symbols`, kinds: 'field', accessibilities: '', modifiers: '' }), glob, { name: `${name}_style`, capitalization: 'pascal_case', prefix: '', suffix: '', separator: '' }), glob, { name, symbols: `${name}_symbols`, style: `${name}_style`, severity: 'suggestion' }));
    setSelected(name);
  };
  const addStarter = (): void => w((t) => STARTER_RULES.reduce((acc, r) => writeRule(writeStyle(writeSymbols(acc, glob, r.symbols), glob, r.style), glob, r.rule), t));
  const patchSym = (s: NamingSymbols, p: Partial<NamingSymbols>): void => w((t) => writeSymbols(t, glob, { ...s, ...p }));
  const patchSty = (s: NamingStyle, p: Partial<NamingStyle>): void => w((t) => writeStyle(t, glob, { ...s, ...p }));

  return (
    <div className="ec-naming">
      <p className="ec-note">Rules are evaluated by the compiler from most to least specific symbol group (not by file order). Each rule links a <b>symbol group</b> to a <b>naming style</b> with a severity.</p>
      {issues.length > 0 && <ul className="ec-issues">{issues.map((i, k) => <li key={k} className={i.level}>{i.message}</li>)}</ul>}

      <div className="ec-sub"><h4>Rules</h4><Button onClick={() => void addRule()}>Add rule…</Button><Button onClick={addStarter} title="_camelCase private fields, I-prefixed interfaces, PascalCase types">Add MVVM starter rules</Button></div>
      <table className="ec-table">
        <thead><tr><th>Name</th><th>Symbols</th><th>Style</th><th>Severity</th><th>Example</th><th /></tr></thead>
        <tbody>
          {model.rules.map((r) => (
            <tr key={r.name} className={r.name === sel?.name ? 'sel' : ''} onClick={() => setSelected(r.name)}>
              <td><code>{r.name}</code></td>
              <td><Select value={r.symbols} options={symOptions} onChange={(v) => w((t) => writeRule(t, glob, { ...r, symbols: v }))} aria-label="Symbols" /></td>
              <td><Select value={r.style} options={styOptions} onChange={(v) => w((t) => writeRule(t, glob, { ...r, style: v }))} aria-label="Style" /></td>
              <td><Select value={r.severity} options={NAMING_SEVERITIES.map((s) => ({ value: s, label: s }))} onChange={(v) => w((t) => writeRule(t, glob, { ...r, severity: v }))} aria-label="Severity" /></td>
              <td><code>{exampleName(model.styles.find((s) => s.name === r.style))}</code></td>
              <td><button type="button" className="ec-icon" title="Delete rule" onClick={() => w((t) => removeRule(t, glob, r.name))}><UiIcon name="trash" size={14} /></button></td>
            </tr>
          ))}
          {!model.rules.length && <tr><td colSpan={6} className="ec-empty">No naming rules in [{glob}].</td></tr>}
        </tbody>
      </table>
      {sel && <pre className="ec-gen" title="Generated lines">{renderRule(sel, model.symbols.find((s) => s.name === sel.symbols), model.styles.find((s) => s.name === sel.style))}</pre>}

      <div className="ec-sub"><h4>Symbol groups</h4><Button onClick={async () => {
        const name = await promptText({ title: 'New symbol group', label: 'Group name', ok: 'Add', validate: (v) => nameCheck(v) ?? (model.symbols.some((s) => s.name === v) ? 'Already exists' : null) });
        if (name) w((t) => writeSymbols(t, glob, { name, kinds: 'class', accessibilities: '', modifiers: '' }));
      }}>Add group…</Button></div>
      {model.symbols.map((s) => (
        <div key={s.name} className="ec-card">
          <div className="ec-card-h"><code>{s.name}</code><button type="button" className="ec-icon" title="Delete group" onClick={() => w((t) => removeSymbols(t, glob, s.name))}><UiIcon name="trash" size={14} /></button></div>
          <label>Kinds</label><Multi all={NAMING_KINDS} value={s.kinds} onChange={(v) => patchSym(s, { kinds: v })} />
          <label>Accessibilities <span className="ec-dim">(none = any)</span></label><Multi all={NAMING_ACCESS} value={s.accessibilities} onChange={(v) => patchSym(s, { accessibilities: v })} />
          <label>Required modifiers</label><Multi all={NAMING_MODIFIERS} value={s.modifiers} onChange={(v) => patchSym(s, { modifiers: v })} />
        </div>
      ))}

      <div className="ec-sub"><h4>Naming styles</h4><Button onClick={async () => {
        const name = await promptText({ title: 'New naming style', label: 'Style name', ok: 'Add', validate: (v) => nameCheck(v) ?? (model.styles.some((s) => s.name === v) ? 'Already exists' : null) });
        if (name) w((t) => writeStyle(t, glob, { name, capitalization: 'pascal_case', prefix: '', suffix: '', separator: '' }));
      }}>Add style…</Button></div>
      <table className="ec-table">
        <thead><tr><th>Name</th><th>Capitalization</th><th>Prefix</th><th>Suffix</th><th>Separator</th><th>Example</th><th /></tr></thead>
        <tbody>
          {model.styles.map((s) => (
            <tr key={s.name}>
              <td><code>{s.name}</code></td>
              <td><Select value={s.capitalization} options={[{ value: '', label: '(choose)' }, ...NAMING_CAPS.map((c) => ({ value: c, label: c }))]} onChange={(v) => patchSty(s, { capitalization: v })} aria-label="Capitalization" /></td>
              <td><Input className="ec-int" defaultValue={s.prefix} key={`p${s.prefix}`} onBlur={(e) => e.target.value !== s.prefix && patchSty(s, { prefix: e.target.value })} aria-label="Prefix" /></td>
              <td><Input className="ec-int" defaultValue={s.suffix} key={`s${s.suffix}`} onBlur={(e) => e.target.value !== s.suffix && patchSty(s, { suffix: e.target.value })} aria-label="Suffix" /></td>
              <td><Input className="ec-int" defaultValue={s.separator} key={`w${s.separator}`} onBlur={(e) => e.target.value !== s.separator && patchSty(s, { separator: e.target.value })} aria-label="Word separator" /></td>
              <td><code>{exampleName(s)}</code></td>
              <td><button type="button" className="ec-icon" title="Delete style" onClick={() => w((t) => removeStyle(t, glob, s.name))}><UiIcon name="trash" size={14} /></button></td>
            </tr>
          ))}
          {!model.styles.length && <tr><td colSpan={7} className="ec-empty">No naming styles in [{glob}].</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
