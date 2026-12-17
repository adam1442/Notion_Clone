import type { ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Select } from '@/ui/Select';
import { isStyleModified, patchStyle, resetCategory, type DiagConfig } from '../config';
import {
  CATEGORY_LABELS, DEFAULT_COLOR_VAR, UNDERLINE_STYLES, type CategoryId, type CategoryStyle, type StylePatch, type ThemeColors, type ThemeKind,
} from '../types';
import { ColorField, Field, NumberField } from './controls';

const SEED: Record<CategoryId, string> = { error: '#F75464', warning: '#E1A33D', info: '#56A8F5', hint: '#9A9DA3', unnecessary: '#9A9DA3', deprecated: '#CED0D6' };
const UL_OPTIONS = UNDERLINE_STYLES.map((u) => ({ value: u, label: u === 'wavy' ? 'Wavy (squiggle)' : u[0].toUpperCase() + u.slice(1) }));
const DESCRIPTIONS: Record<CategoryId, string> = {
  error: 'Compiler errors and other severity-Error diagnostics.',
  warning: 'Compiler / analyzer warnings.',
  info: 'Roslyn “Suggestion” (Information) diagnostics.',
  hint: 'Hint-level diagnostics (Roslyn “Hidden”) — drawn as three dots by default.',
  unnecessary: 'Code reported with the Unnecessary tag (unused usings, locals, …).',
  deprecated: 'Symbols reported with the Deprecated tag ([Obsolete]).',
};

interface Props { cat: CategoryId; style: CategoryStyle; theme: ThemeKind; cfg: DiagConfig }

/** Every appearance property of one category (design: Settings ▸ Display). Edits are written immediately (live preview). */
export function CategoryCard({ cat, style, theme, cfg }: Props) {
  const colors = style[theme];
  const tagged = cat === 'unnecessary' || cat === 'deprecated';
  const set = (p: StylePatch): void => patchStyle(cat, p);
  const reset = (prop: keyof CategoryStyle): (() => void) => () => set({ [prop]: undefined } as StylePatch);
  const row = (title: string, prop: keyof CategoryStyle, control: ReactNode, desc?: string): ReactNode => (
    <Field title={title} desc={desc} modified={isStyleModified(cat, prop)} onReset={reset(prop)}>{control}</Field>
  );
  const bool = (title: string, prop: 'show' | 'strike' | 'italic' | 'bold' | 'box' | 'gutter' | 'overview' | 'minimap', desc?: string): ReactNode =>
    row(title, prop, <Checkbox checked={style[prop]} onChange={(v) => set({ [prop]: v } as StylePatch)} label={style[prop] ? 'On' : 'Off'} />, desc);
  const color = (title: string, key: keyof ThemeColors, desc?: string, alpha = true): ReactNode => (
    <Field title={`${title} (${theme})`} desc={desc} modified={isStyleModified(cat, `${theme}.${key}`)} onReset={() => set({ [theme]: { [key]: undefined } })}>
      <ColorField label={`${CATEGORY_LABELS[cat]} ${title}`} value={colors[key]} seed={SEED[cat]} alpha={alpha} onChange={(v) => set({ [theme]: { [key]: v } })} />
    </Field>
  );
  const modifiedAny = Object.keys(style).some((k) => isStyleModified(cat, k as keyof CategoryStyle));
  const swatchColor = colors.underline ?? DEFAULT_COLOR_VAR[cat];
  return (
    <details className="dx-card" open={cat === 'error'}>
      <summary>
        <span className="dx-swatch" style={{ background: swatchColor, opacity: style.show ? 1 : 0.25 }} />
        {CATEGORY_LABELS[cat]}
        {!style.show ? <span className="dx-chip">hidden</span> : null}
        {modifiedAny ? <span className="dx-chip">modified</span> : null}
        <span className="dx-spacer" />
        <Button variant="ghost" disabled={!modifiedAny} onClick={(e) => { e.preventDefault(); resetCategory(cat); }}>Reset</Button>
      </summary>
      <div className="dx-card-body">
        <div className="st-note">{DESCRIPTIONS[cat]}</div>
        {bool('Show in editor', 'show', 'Off = the pipeline filters these diagnostics out completely (no marker, no hover, no lightbulb).')}
        {row('Underline style', 'underline', <Select aria-label="Underline style" value={style.underline} options={UL_OPTIONS} onChange={(v) => set({ underline: v as CategoryStyle['underline'] })} />, 'Native squiggles are replaced by CSS text-decoration as soon as anything here is customised.')}
        {row('Underline thickness', 'thickness', <NumberField label="Underline thickness" value={style.thickness} min={1} max={3} unit="px" onChange={(v) => set({ thickness: v })} />)}
        {row('Underline offset', 'offset', <NumberField label="Underline offset" value={style.offset} min={0} max={8} unit="px" onChange={(v) => set({ offset: v })} />)}
        {color('Underline color', 'underline', 'Default = the theme token (editorError/Warning/Info/Hint foreground).')}
        {bool('Strikethrough', 'strike', 'Draw a line through the text; combines with the underline.')}
        {color('Strikethrough color', 'strike', 'Default = same as the underline color.')}
        {color('Text color', 'text', 'Recolors the text of the range.')}
        {color('Background highlight', 'background', 'Background behind the text (use the alpha slider for a soft highlight).')}
        {bool('Border / box', 'box', 'Draw a 1px box around the range.')}
        {style.box ? color('Border color', 'border') : null}
        {row('Opacity', 'opacity', <NumberField label="Opacity" value={style.opacity} min={0.2} max={1} step={0.05} onChange={(v) => set({ opacity: v })} />, cat === 'unnecessary' ? 'Fade level of unused code (needs “Fade unused code”).' : 'Text opacity of the range (0.2–1.0).')}
        {bool('Italic', 'italic')}
        {bool('Bold', 'bold')}
        {!tagged ? bool('Gutter glyph', 'gutter', 'Icon in the gutter next to the line (also enables the glyph margin).') : null}
        {bool('Overview ruler mark', 'overview', 'Mark on the scrollbar / error stripe.')}
        {color('Overview / minimap color', 'overview', 'Default = the theme’s overview-ruler color.', false)}
        {bool('Minimap mark', 'minimap', 'Mark in the minimap (the minimap itself is off by default).')}
        <div className="st-note">Active preview theme: <b>{cfg.theme}</b>. Colors are stored per theme; other properties are shared.</div>
      </div>
    </details>
  );
}
