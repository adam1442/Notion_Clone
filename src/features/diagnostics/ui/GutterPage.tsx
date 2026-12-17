import { Select } from '@/ui/Select';
import { patchStyle, useDiagConfig } from '../config';
import { CATEGORY_LABELS, SETTING_KEYS as K, type CategoryId } from '../types';
import { Checkbox } from '@/ui/Checkbox';
import { DefRow, Field, Section } from './controls';

const MARKED: readonly CategoryId[] = ['error', 'warning', 'info', 'hint'];
const LEVELS: Record<string, readonly CategoryId[]> = { none: [], errors: ['error'], warnings: ['error', 'warning'], all: MARKED };

/** Settings ▸ Inspections & Diagnostics ▸ Gutter, Ruler & Inline. */
export function GutterPage() {
  const cfg = useDiagConfig();
  const on = MARKED.filter((c) => cfg.styles[c].gutter);
  const current = Object.entries(LEVELS).find(([, l]) => l.length === on.length && l.every((c) => on.includes(c)))?.[0] ?? 'custom';
  const setLevel = (v: string): void => {
    const l = LEVELS[v] ?? [];
    for (const c of MARKED) patchStyle(c, { gutter: l.includes(c) });
  };
  return (
    <div>
      <Section title="Gutter glyphs" note="Icons in the gutter next to lines with diagnostics (enables the glyph margin only while on).">
        <Field title="Show glyphs for" desc="Quick selection; fine-grained control is available per category on the Display page.">
          <Select aria-label="Gutter glyph level" value={current} options={[...Object.keys(LEVELS).map((k) => ({ value: k, label: { none: 'Nothing', errors: 'Errors', warnings: 'Errors and warnings', all: 'All severities' }[k] ?? k })), ...(current === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])]} onChange={setLevel} />
        </Field>
      </Section>
      <Section title="Overview ruler (error stripe) and minimap marks" note="Overview marks are theme colors of the editor; the minimap itself is controlled by Editor ▸ Appearance ▸ Minimap (off by default).">
        {MARKED.map((c) => (
          <Field key={c} title={CATEGORY_LABELS[c]}>
            <span className="st-inline">
              <Checkbox checked={cfg.styles[c].overview} onChange={(v) => patchStyle(c, { overview: v })} label="Overview ruler" />
              <Checkbox checked={cfg.styles[c].minimap} onChange={(v) => patchStyle(c, { minimap: v })} label="Minimap" />
            </span>
          </Field>
        ))}
      </Section>
      <Section title="Inline messages (error lens)" note={cfg.powerSave ? 'Power Save Mode is on: inline messages are disabled.' : 'Computed for visible lines only (max 200), throttled. Off by default to save CPU on weak machines.'}>
        {[K.inlineMode, K.inlineMin, K.inlineMax, K.inlineOpacity].map((k) => <DefRow key={k} k={k} />)}
      </Section>
    </div>
  );
}
