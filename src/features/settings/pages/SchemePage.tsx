import { useMemo, useState, type ReactElement } from 'react';
import { useSettings } from '@/state/settings.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { COLOR_SCHEME_KEY } from '@/features/editor/monaco/themes';
import { saveSchemeOverrides } from '@/features/editor/monaco/colorOverrides';
import { defaultLook, getSchemeOverrides, resolveLook, SCHEME_ENTRIES, type SchemeEntry, type SchemeKind, type SchemeOverrides, type StyleOverride } from '@/features/editor/monaco/riderScheme';
import { ColorSchemePage } from './EditorPages';

type Seg = [text: string, entry: string | null];
const CS: Seg[][] = [
  [['using ', 'keyword'], ['System', 'namespace'], [';', 'punctuation']],
  [['namespace ', 'keyword'], ['Billing', 'namespace'], [';', 'punctuation']],
  [['/// <', 'docComment'], ['summary', 'docTag'], ['>Invoice</', 'docComment'], ['summary', 'docTag'], ['>', 'docComment']],
  [['[', 'attribute'], ['Serializable', 'attribute'], [']', 'attribute']],
  [['public sealed class ', 'keyword'], ['Invoice', 'class'], ['<', 'operator'], ['T', 'typeParameter'], ['> : ', 'operator'], ['IDisposable', 'interface']],
  [['{', 'punctuation']],
  [['    private readonly ', 'keyword'], ['List', 'class'], ['<', 'operator'], ['T', 'typeParameter'], ['> ', 'operator'], ['_items', 'field'], [' = ', 'operator'], ['new', 'keyword'], ['();', 'punctuation']],
  [['    public const int ', 'keyword'], ['Max', 'constant'], [' = ', 'operator'], ['10', 'number'], [';', 'punctuation']],
  [['    public static int ', 'keyword'], ['Count', 'property'], [' { get; set; }', 'punctuation']],
  [['    public event ', 'keyword'], ['EventHandler', 'delegate'], [' ', null], ['Changed', 'event'], [';', 'punctuation']],
  [['    public enum ', 'keyword'], ['State', 'enum'], [' { ', 'punctuation'], ['Open', 'enumMember'], [' }', 'punctuation']],
  [['    public ', 'keyword'], ['Point', 'struct'], [' ', null], ['Total', 'method'], ['(int ', 'keyword'], ['factor', 'parameter'], [')', 'punctuation']],
  [['    {', 'punctuation']],
  [['        var ', 'keyword'], ['text', 'local'], [' = ', 'operator'], ['"Total:\\n"', 'string'], [' + ', 'operator'], ['\\n', 'escape'], [';', 'punctuation']],
  [['        // سلام دنیا — comment', 'comment']],
  [['#if DEBUG', 'preprocessor']],
  [['        Log(', 'method'], ['1.5', 'number'], [');', 'punctuation']],
  [['#endif', 'preprocessor']],
  [['    }', 'punctuation']],
  [['}', 'punctuation']],
];
const XAML: Seg[][] = [
  [['<', 'punctuation'], ['Window', 'xamlTag'], [' ', null], ['xmlns', 'xamlDirective'], ['=', 'punctuation'], ['"http://…/presentation"', 'xamlValue']],
  [['        ', null], ['x', 'xamlPrefix'], [':', 'punctuation'], ['Class', 'xamlDirective'], ['=', 'punctuation'], ['"App.Main"', 'xamlValue'], ['>', 'punctuation']],
  [['  <', 'punctuation'], ['Grid', 'xamlTag'], [' ', null], ['Margin', 'xamlAttr'], ['=', 'punctuation'], ['"8"', 'xamlValue'], ['>', 'punctuation']],
  [['    <', 'punctuation'], ['TextBox', 'xamlTag'], [' ', null], ['Grid.Row', 'xamlAttached'], ['="1" ', 'xamlValue'], ['Text', 'xamlAttr'], ['="{', 'xamlValue'], ['Binding', 'xamlMarkupExt'], [' Title}"', 'xamlValue'], ['/>', 'punctuation']],
];

const KIND_LABEL: Record<SchemeKind, string> = { dark: 'Islands Dark (Rider Dark colors)', light: 'Islands Light', darcula: 'Darcula' };
const BG: Record<SchemeKind, string> = { dark: '#1E1F22', light: '#FFFFFF', darcula: '#2B2B2B' };
const HEX = /^#?[0-9a-f]{6}$/i;

export function RiderSchemePage(): ReactElement {
  const theme = useSettings((s) => s.theme);
  const darcula = useSettings((s) => s.values[COLOR_SCHEME_KEY]) === 'darcula';
  const [kind, setKind] = useState<SchemeKind>(darcula ? 'darcula' : theme === 'light' ? 'light' : 'dark');
  const [all, setAll] = useState<SchemeOverrides>(() => getSchemeOverrides());
  const [sel, setSel] = useState<string>('class');
  const entry = SCHEME_ENTRIES.find((x) => x.id === sel) ?? SCHEME_ENTRIES[0];
  const groups = useMemo(() => [...new Set(SCHEME_ENTRIES.map((x) => x.group))], []);
  const look = resolveLook(entry, kind, all);
  const [hex, setHex] = useState('');

  const commit = (next: SchemeOverrides): void => { setAll(next); void saveSchemeOverrides(next); };
  const patch = (e: SchemeEntry, p: StyleOverride): void => {
    const cur = { ...(all[kind]?.[e.id] ?? {}), ...p };
    const d = defaultLook(e, kind);
    // Keep only the differences from the defaults so a later change of the defaults still applies.
    const diff: StyleOverride = {};
    if (cur.fg && cur.fg.toUpperCase() !== d.fg.toUpperCase()) diff.fg = cur.fg.toUpperCase();
    for (const k of ['bold', 'italic', 'underline'] as const) if (cur[k] !== undefined && cur[k] !== d[k]) diff[k] = cur[k];
    const rest = { ...(all[kind] ?? {}) };
    if (Object.keys(diff).length) rest[e.id] = diff; else delete rest[e.id];
    commit({ ...all, [kind]: rest });
  };
  const modified = (id: string): boolean => !!all[kind]?.[id];
  const styleFor = (id: string | null): React.CSSProperties => {
    const e = SCHEME_ENTRIES.find((x) => x.id === id);
    if (!e) return {};
    const l = resolveLook(e, kind, all);
    return { color: `#${l.fg}`, fontWeight: l.bold ? 700 : 400, fontStyle: l.italic ? 'italic' : 'normal', textDecoration: l.underline ? 'underline' : 'none', outline: id === sel ? '1px solid #3574F0' : 'none', cursor: 'pointer' };
  };
  const renderLines = (lines: Seg[][]): ReactElement[] => lines.map((line, i) => (
    <div key={i} style={{ whiteSpace: 'pre' }}>{line.map(([t, id], j) => <span key={j} style={styleFor(id)} onClick={() => id && setSel(id)}>{t}</span>)}</div>
  ));

  return (
    <div>
      <div className="st-toolbar" style={{ alignItems: 'center' }}>
        <span>Scheme:</span>
        <Select value={kind} onChange={(v) => setKind(v as SchemeKind)} options={(Object.keys(KIND_LABEL) as SchemeKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        <Button onClick={() => useSettings.getState().setValue(COLOR_SCHEME_KEY, kind === 'darcula' ? 'darcula' : 'auto')}>{kind === 'darcula' ? 'Use Darcula' : 'Follow IDE theme'}</Button>
        <Button onClick={() => commit({ ...all, [kind]: {} })}>Reset scheme to defaults</Button>
      </div>
      <div className="st-note">Colors apply to C# (Roslyn semantic highlighting) and XAML. Changes are applied to open editors immediately. Click a token in the preview to select it.</div>
      <div style={{ display: 'flex', gap: 12, marginTop: 8, minHeight: 240 }}>
        <div style={{ width: 270, maxHeight: 280, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 6 }} role="listbox" aria-label="Color scheme entries">
          {groups.map((g) => (
            <div key={g}>
              <div className="st-title" style={{ padding: '4px 8px' }}>{g}</div>
              {SCHEME_ENTRIES.filter((x) => x.group === g).map((x) => (
                <div key={x.id} role="option" aria-selected={sel === x.id} className="st-list-item" data-selected={sel === x.id || undefined} style={{ paddingLeft: 20, display: 'flex', gap: 6, alignItems: 'center' }} onClick={() => { setSel(x.id); setHex(''); }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: `#${resolveLook(x, kind, all).fg}`, border: '1px solid var(--border)' }} />
                  <span style={{ fontWeight: modified(x.id) ? 700 : 400 }}>{x.label}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="st-title">{entry.label}</div>
          <div className="st-toolbar">
            <Checkbox checked={look.bold} onChange={(v) => patch(entry, { bold: v })} label="Bold" />
            <Checkbox checked={look.italic} onChange={(v) => patch(entry, { italic: v })} label="Italic" />
            <Checkbox checked={look.underline} onChange={(v) => patch(entry, { underline: v })} label="Underline" />
          </div>
          <div className="st-toolbar" style={{ alignItems: 'center' }}>
            <span>Foreground</span>
            <input type="color" aria-label="Foreground color" value={`#${look.fg.toLowerCase()}`} onChange={(ev) => patch(entry, { fg: ev.target.value.replace('#', '') })} style={{ width: 44, height: 26, padding: 0, border: '1px solid var(--border)', background: 'transparent' }} />
            <Input aria-label="Foreground hex" style={{ width: 96 }} value={hex || `#${look.fg}`} invalid={!!hex && !HEX.test(hex)} onChange={(ev) => { setHex(ev.target.value); if (HEX.test(ev.target.value)) patch(entry, { fg: ev.target.value.replace('#', '') }); }} onBlur={() => setHex('')} />
            <Button disabled={!modified(entry.id)} onClick={() => { const rest = { ...(all[kind] ?? {}) }; delete rest[entry.id]; commit({ ...all, [kind]: rest }); setHex(''); }}>Reset</Button>
          </div>
          <div className="st-note">Default: #{defaultLook(entry, kind).fg}{defaultLook(entry, kind).italic ? ' italic' : ''}. {entry.italicMods.length > 0 ? `${entry.italicMods.join(', ')} symbols are drawn in italic.` : ''}</div>
        </div>
      </div>
      <div style={{ marginTop: 10, padding: 10, border: '1px solid var(--border)', borderRadius: 6, background: BG[kind], fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: 1.5, overflow: 'auto' }} aria-label="Preview">
        {renderLines(CS)}
        <div style={{ height: 8 }} />
        {renderLines(XAML)}
      </div>
      <details style={{ marginTop: 14 }}>
        <summary className="st-title" style={{ cursor: 'pointer' }}>Advanced: UI / editor color overrides (JSON)</summary>
        <ColorSchemePage />
      </details>
    </div>
  );
}
