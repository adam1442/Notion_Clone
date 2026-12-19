import { memo, useState } from 'react';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { SEVERITIES, joinValue, splitValue, type OptDef } from './catalog';
import { removeKey, setKey, type EcEntry } from './ecModel';
import type { Origin } from './ecEffective';

export interface RowProps {
  opt: OptDef;
  glob: string | null;
  entry: EcEntry | undefined;
  origin: Origin | undefined;
  targetName: string;
  showPreview: boolean;
  invalid: string | null;
  apply(fn: (t: string) => string): void;
}

const UNSET = '';
const SEV_OPTIONS = [{ value: UNSET, label: '(no severity)' }, ...SEVERITIES.map((s) => ({ value: s, label: s }))];

function Preview({ opt, current }: { opt: OptDef; current: string }) {
  const pv = opt.pv;
  if (!pv) return <div className="ec-pv-none">No preview snippet for this option.</div>;
  const keys = Object.keys(pv).slice(0, 4);
  return (
    <div className="ec-pv">
      {keys.map((k, i) => (
        <div key={k} className={`ec-pv-box${k === current ? ' on' : ''}`}>
          <div className="ec-pv-h">{i === 0 && keys.length > 1 ? 'Before · ' : i === 1 ? 'After · ' : ''}<code>{k}</code>{k === current ? ' · current' : ''}</div>
          <pre>{pv[k]}</pre>
        </div>
      ))}
    </div>
  );
}

function Flags({ opt, main, set }: { opt: OptDef; main: string; set(v: string): void }) {
  const cur = main.split(',').map((s) => s.trim()).filter(Boolean);
  const toggle = (t: string): void => {
    let next: string[];
    if (t === 'all' || t === 'none') next = cur.includes(t) ? [] : [t];
    else {
      const base = cur.filter((c) => c !== 'all' && c !== 'none');
      next = base.includes(t) ? base.filter((c) => c !== t) : [...base, t];
    }
    set(next.join(', '));
  };
  return (
    <div className="ec-flags">
      {(opt.values ?? []).map((v) => <button key={v} type="button" className={`ec-chip${cur.includes(v) ? ' on' : ''}`} onClick={() => toggle(v)}>{v}</button>)}
    </div>
  );
}

function OptionRowImpl({ opt, glob, entry, origin, targetName, showPreview, invalid, apply }: RowProps) {
  const [open, setOpen] = useState(showPreview);
  const raw = entry?.value ?? '';
  const { main, sev } = splitValue(raw);
  const disabled = glob === null;
  const write = (m: string, s: string | null): void => {
    if (glob === null) return;
    if (!m) apply((t) => removeKey(t, glob, opt.key));
    else apply((t) => setKey(t, glob, opt.key, joinValue(m, opt.sev ? s : null)));
  };
  const options = (vals: readonly string[]) => [{ value: UNSET, label: '(not set)' }, ...vals.map((v) => ({ value: v, label: v }))];
  const lower = main.toLowerCase();
  const fromOther = origin && (origin.glob !== glob || !!targetName);

  return (
    <div className={`ec-opt${entry ? ' set' : ''}${invalid ? ' bad' : ''}`}>
      <div className="ec-opt-main">
        <div className="ec-opt-text">
          <div className="ec-opt-label">{opt.label}{opt.def !== undefined && <span className="ec-badge" title="Documented IDE default">default: {opt.def}</span>}</div>
          <div className="ec-opt-key"><code>{opt.key}</code></div>
          <div className="ec-opt-desc">{opt.desc}</div>
          {invalid && <div className="ec-err">{invalid}</div>}
          {origin && fromOther && <div className="ec-eff" title={origin.file}>Effective for {targetName}: <b>{origin.value}</b> · [{origin.glob}] line {origin.line} of {origin.file.split(/[\\/]/).slice(-2).join('/')}</div>}
          {origin && !fromOther && <div className="ec-eff">Effective for {targetName}: <b>{origin.value}</b> (this section)</div>}
        </div>
        <div className="ec-opt-ctl">
          {opt.kind === 'bool' && <Select value={lower} options={options(['true', 'false'])} disabled={disabled} onChange={(v) => write(v, sev)} aria-label={opt.label} />}
          {opt.kind === 'enum' && <Select value={(opt.values ?? []).includes(lower) ? lower : main ? main : UNSET} options={(opt.values ?? []).includes(lower) || !main ? options(opt.values ?? []) : [...options(opt.values ?? []), { value: main, label: `${main} (unknown)` }]} disabled={disabled} onChange={(v) => write(v, sev)} aria-label={opt.label} />}
          {opt.kind === 'int' && <IntInput opt={opt} value={main} disabled={disabled} onCommit={(v) => write(v, sev)} />}
          {opt.kind === 'text' && <IntInput opt={opt} value={main} disabled={disabled} onCommit={(v) => write(v, sev)} />}
          {opt.kind === 'flags' && <Flags opt={opt} main={main} set={(v) => write(v, sev)} />}
          {opt.sev && <Select className="ec-sev" value={sev ?? UNSET} options={SEV_OPTIONS} disabled={disabled || !main} onChange={(v) => write(main, v || null)} aria-label={`${opt.label} severity`} />}
          <button type="button" className="ec-icon" title="Show before / after preview" onClick={() => setOpen(!open)}><UiIcon name="eye" size={14} /></button>
          <button type="button" className="ec-icon" title="Reset to default (removes the line)" disabled={!entry || disabled} onClick={() => glob !== null && apply((t) => removeKey(t, glob, opt.key))}><UiIcon name="undo" size={14} /></button>
        </div>
      </div>
      {open && <Preview opt={opt} current={lower} />}
    </div>
  );
}

function IntInput({ opt, value, disabled, onCommit }: { opt: OptDef; value: string; disabled: boolean; onCommit(v: string): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = (): void => {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <Input className="ec-int" value={shown} disabled={disabled} placeholder={opt.values?.length ? `number or ${opt.values.join('/')}` : opt.kind === 'int' ? 'number' : ''}
      onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }} aria-label={opt.label} />
  );
}

export const OptionRow = memo(OptionRowImpl);
