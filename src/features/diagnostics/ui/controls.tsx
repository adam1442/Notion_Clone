import { useState, type ReactNode } from 'react';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { getDefinition } from '@/features/settings/registry';
import { resetSetting, setSetting, useSetting } from '@/features/settings/api';
import { useSettings } from '@/state/settings.store';
import type { Layer } from '../config';
import './diagnostics.css';

/** One settings row with the Settings dialog conventions: description, modified indicator, per-setting reset. */
export function Field({ title, desc, modified, onReset, children }: { title: string; desc?: string; modified?: boolean; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="st-row" data-modified={modified ? 'true' : undefined}>
      <span className="st-dot" aria-hidden />
      <div className="st-body">
        <div className="st-title">{title}</div>
        {desc ? <div className="st-desc">{desc}</div> : null}
        <div className="dx-ctl">{children}</div>
      </div>
      <button type="button" className="st-reset" disabled={!modified} onClick={onReset} title="Reset to default" aria-label={`Reset ${title}`}>↺</button>
    </div>
  );
}

/** A row generated from a registered `SettingDefinition` (boolean / number / enum) that writes immediately to the store. */
export function DefRow({ k, layer = 'app' }: { k: string; layer?: Layer }) {
  const def = getDefinition(k);
  const value = useSetting<unknown>(k);
  const modified = useSettings((s) => k in s.appValues || k in s.workspaceValues);
  if (!def) return null;
  const write = (v: unknown): void => void setSetting(k, v, layer);
  let control: ReactNode;
  if (def.type === 'boolean') control = <Checkbox checked={value === true} onChange={write} label={value === true ? 'On' : 'Off'} />;
  else if (def.type === 'enum') control = <Select aria-label={def.title} value={String(value)} options={(def.enum ?? []).map((v) => ({ value: v, label: def.enumLabels?.[v] ?? v }))} onChange={write} />;
  else control = <NumberField value={Number(value)} min={def.min} max={def.max} step={def.step} unit={def.unit} onChange={write} label={def.title} />;
  return <Field title={def.title} desc={def.description} modified={modified} onReset={() => (layer === 'app' ? resetSetting(k) : useSettings.getState().resetValue(k, layer))}>{control}</Field>;
}

export function NumberField({ value, min, max, step = 1, unit, onChange, label }: { value: number; min?: number; max?: number; step?: number; unit?: string; onChange(v: number): void; label?: string }) {
  return (
    <span className="st-inline">
      <input className="input st-num" type="number" aria-label={label} value={Number.isFinite(value) ? value : 0} min={min} max={max} step={step} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.min(max ?? n, Math.max(min ?? n, n))); }} />
      {unit ? <span className="st-unit">{unit}</span> : null}
    </span>
  );
}

const HEX6 = /^#[0-9a-f]{6}/i;
function parse(v: string | undefined, seed: string): { rgb: string; a: number } {
  const s = v && HEX6.test(v) ? v : seed;
  return { rgb: s.slice(0, 7), a: s.length >= 9 ? parseInt(s.slice(7, 9), 16) / 255 : 1 };
}
const compose = (rgb: string, a: number): string => (a >= 0.995 ? rgb : `${rgb}${Math.round(a * 255).toString(16).padStart(2, '0')}`).toUpperCase().replace(/^#/, '#');

/** Color with alpha. `undefined` = linked to the theme default (checkbox). */
export function ColorField({ value, seed, onChange, label, alpha = true }: { value: string | undefined; seed: string; onChange(v: string | undefined): void; label: string; alpha?: boolean }) {
  const p = parse(value, seed);
  const [hex, setHex] = useState<string | null>(null);
  return (
    <span className="st-inline dx-color">
      <Checkbox checked={value === undefined} onChange={(on) => onChange(on ? undefined : compose(p.rgb, p.a))} label="Theme default" />
      {value === undefined ? null : (
        <>
          <input type="color" aria-label={`${label} color`} value={p.rgb.toLowerCase()} onChange={(e) => onChange(compose(e.target.value, p.a))} />
          <Input aria-label={`${label} hex`} className="dx-hex" value={hex ?? value} onChange={(e) => { setHex(e.target.value); if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(e.target.value)) onChange(e.target.value.toUpperCase()); }} onBlur={() => setHex(null)} />
          {alpha ? (
            <label className="dx-alpha">
              <span className="st-unit">alpha</span>
              <input type="range" min={0} max={100} value={Math.round(p.a * 100)} aria-label={`${label} alpha`} onChange={(e) => onChange(compose(p.rgb, Number(e.target.value) / 100))} />
              <span className="st-unit">{Math.round(p.a * 100)}%</span>
            </label>
          ) : null}
        </>
      )}
    </span>
  );
}

export function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="st-section">
      <div className="st-section-title">{title}</div>
      {note ? <div className="st-note">{note}</div> : null}
      {children}
    </section>
  );
}
