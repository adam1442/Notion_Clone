import { useEffect, useRef, useState, type ReactNode } from 'react';
import { platform } from '@/app/services';
import { eventToKey, formatKeybinding, normalizeBinding } from '@/actions/keys';
import { useSettings } from '@/state/settings.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { UiIcon } from '@/ui/icons/UiIcon';
import { POWER_SAVE_OVERLAY } from './definitions';
import { useDraft } from './draft';
import type { SettingDefinition } from './types';

export function Mark({ text, query }: { text: string; query: string }): ReactNode {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return text;
  const re = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i} className="st-mark">{part}</mark> : part));
}

/** Press-keys capture field (also used by the Keymap page). Disables global hotkeys while focused. */
export function KeyCapture({ value, onChange, placeholder = 'Press a shortcut…', chords = true }: { value: string; onChange(v: string): void; placeholder?: string; chords?: boolean }) {
  const [pending, setPending] = useState('');
  return (
    <input
      className="input st-keycap"
      data-key-capture
      readOnly
      value={pending ? `${formatKeybinding(pending)}, …` : value ? formatKeybinding(value) : ''}
      placeholder={placeholder}
      onBlur={() => setPending('')}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape' && pending) { setPending(''); return; }
        if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) { setPending(''); onChange(''); return; }
        const k = eventToKey(e.nativeEvent);
        if (!k) return;
        if (chords && !pending && !/^(Ctrl|Alt|Meta)\+/.test(k) && !/^F\d+$/.test(k) && k !== 'Escape') { setPending(k); return; }
        const full = normalizeBinding(pending ? `${pending} ${k}` : k);
        setPending('');
        onChange(full);
      }}
    />
  );
}

function NumberControl({ def, value, onChange }: { def: SettingDefinition; value: number; onChange(v: number): void }) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(String(value)); }, [value]);
  const bump = (dir: 1 | -1): void => {
    const step = def.step ?? 1;
    const base = Number.isFinite(parseFloat(text)) ? parseFloat(text) : value;
    const decimals = (String(step).split('.')[1] ?? '').length;
    let n = Number((base + dir * step).toFixed(decimals));
    if (def.min !== undefined) n = Math.max(def.min, n);
    if (def.max !== undefined) n = Math.min(def.max, n);
    setText(String(n));
    onChange(n);
  };
  return (
    <span className="st-inline">
      <Input
        type="number"
        className="st-num"
        value={text}
        min={def.min}
        max={def.max}
        step={def.step ?? 1}
        aria-label={def.title}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setText(String(value)); }}
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onChange(n);
        }}
      />
      <span className="num-stepper">
        <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => bump(-1)}><UiIcon name="minus" size={12} /></button>
        <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => bump(1)}><UiIcon name="plus" size={12} /></button>
      </span>
      {def.unit && <span className="st-unit">{def.unit}</span>}
    </span>
  );
}

function Control({ def }: { def: SettingDefinition }) {
  const api = useDraft();
  const value = api.valueOf(def.key);
  const set = (v: unknown): void => api.stage(def.key, v);
  switch (def.type) {
    case 'boolean':
      return <Switch block checked={value === true} onChange={set} label={<span className="st-title">{def.title}</span>} />;
    case 'number':
      return <NumberControl def={def} value={typeof value === 'number' ? value : 0} onChange={set} />;
    case 'enum':
      return (
        <Select
          aria-label={def.title}
          value={String(value)}
          onChange={set}
          options={(def.enum ?? []).map((v) => ({ value: v, label: def.enumLabels?.[v] ?? v }))}
        />
      );
    case 'string[]':
      return <textarea className="input st-area" aria-label={def.title} rows={4} value={Array.isArray(value) ? value.join('\n') : ''} onChange={(e) => set(e.target.value.split('\n').filter((l) => l.length > 0))} />;
    case 'keybinding':
      return <KeyCapture value={String(value ?? '')} onChange={set} />;
    case 'color':
      return (
        <span className="st-inline">
          <input type="color" aria-label={def.title} value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#000000'} onChange={(e) => set(e.target.value)} />
          <Input value={String(value ?? '')} onChange={(e) => set(e.target.value)} aria-label={`${def.title} (hex)`} />
        </span>
      );
    case 'custom':
      return <textarea className="input st-area st-mono" aria-label={def.title} rows={5} value={typeof value === 'string' ? value : JSON.stringify(value, null, 2)} onChange={(e) => { try { set(JSON.parse(e.target.value)); } catch { set(e.target.value); } }} />;
    case 'path':
      return (
        <span className="st-inline">
          <Input value={String(value ?? '')} aria-label={def.title} onChange={(e) => set(e.target.value)} />
          <Button
            onClick={() => {
              const dialog = platform().dialog;
              void (/dir|folder/i.test(def.key) ? dialog.pickFolder({ title: def.title }) : dialog.pickFile({ title: def.title })).then((p) => { if (p) set(p); });
            }}
          >
            Browse…
          </Button>
        </span>
      );
    default:
      return def.multiline
        ? <textarea className="input st-area" aria-label={def.title} rows={4} value={String(value ?? '')} onChange={(e) => set(e.target.value)} />
        : <Input value={String(value ?? '')} aria-label={def.title} onChange={(e) => set(e.target.value)} />;
  }
}

export function SettingRow({ def }: { def: SettingDefinition }) {
  const api = useDraft();
  const ref = useRef<HTMLDivElement>(null);
  const hasWs = useSettings((s) => def.key in s.workspaceValues);
  const modified = api.isModified(def.key);
  const err = api.errorOf(def.key);
  const focused = api.focusKey === def.key;
  const overlaid = api.powerSave && def.key in POWER_SAVE_OVERLAY;
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'center' }); }, [focused]);
  const showTitle = def.type !== 'boolean';
  return (
    <div ref={ref} className="st-row" data-focused={focused || undefined} data-modified={modified || undefined}>
      <span className="st-dot" title={modified ? 'Modified' : undefined} aria-hidden="true" />
      <div className="st-body">
        {showTitle && (
          <label className="st-title">
            <Mark text={def.title} query={api.query} />
            {def.restartRequired && <span className="st-badge" title="Takes effect after restarting the language server / app">restart</span>}
            {def.experimental && <span className="st-badge st-exp">experimental</span>}
          </label>
        )}
        <div className="st-control"><Control def={def} /></div>
        {def.description && <div className="st-desc"><Mark text={def.description} query={api.query} /></div>}
        {err && <div className="st-error" role="alert">{err}</div>}
        {overlaid && <div className="st-note">Currently overridden by Power Save Mode.</div>}
        {def.scope === 'workspace' && api.hasWorkspace && (
          <div className="st-scope">
            <Checkbox checked={api.scopeOf(def.key) === 'workspace'} onChange={(on) => api.stage(def.key, api.valueOf(def.key), on ? 'workspace' : 'app')} label="For this workspace only" />
            {hasWs && <span className="st-note">has workspace override</span>}
          </div>
        )}
        {def.type === 'boolean' && def.restartRequired && <span className="st-badge">restart</span>}
      </div>
      <button className="st-reset" disabled={!modified} onClick={() => api.stageReset(def.key)} aria-label={`Reset ${def.title}`} data-tooltip="Reset to default"><UiIcon name="undo" size={14} /></button>
    </div>
  );
}

/** Renders definitions grouped under section headers. */
export function SettingsGroups({ defs }: { defs: SettingDefinition[] }) {
  const api = useDraft();
  const get = (k: string): unknown => api.valueOf(k);
  const visible = defs.filter((d) => !d.visibleWhen || d.visibleWhen(get));
  const groups = new Map<string, SettingDefinition[]>();
  for (const d of visible) {
    const g = d.group ?? '';
    const list = groups.get(g) ?? [];
    list.push(d);
    groups.set(g, list);
  }
  return (
    <>
      {Array.from(groups.entries()).map(([g, list]) => (
        <section key={g} className="st-section" aria-label={g || undefined}>
          {g && <h3 className="st-section-title">{g}</h3>}
          {list.map((d) => <SettingRow key={d.key} def={d} />)}
        </section>
      ))}
    </>
  );
}
