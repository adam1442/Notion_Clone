import { useState } from 'react';
import { Button } from '@/ui/Button';
import { useDiagConfig } from '../config';
import { CATEGORY_IDS, SETTING_KEYS as K, type ThemeKind } from '../types';
import { CategoryCard } from './CategoryCard';
import { DefRow, Section } from './controls';
import { LivePreview } from './LivePreview';

/** Settings ▸ Editor ▸ Inspections & Diagnostics ▸ Display. */
export function DisplayPage() {
  const cfg = useDiagConfig();
  const [editTheme, setEditTheme] = useState<ThemeKind>(cfg.theme);
  return (
    <div>
      <LivePreview />
      <Section title="Master switches" note="Changes apply instantly. Defaults reproduce the current look; nothing is overridden until you change something.">
        {[K.squiggles, K.showUnused, K.showDeprecated, K.lightbulb, K.hoverDelay, K.hoverSticky, K.quickSuggestions, K.parameterHints].map((k) => <DefRow key={k} k={k} />)}
      </Section>
      <Section title="Per-severity appearance" note="Underline style, colors (separate for Islands Dark / Islands Light), strikethrough, background, opacity and marks for each category.">
        <div className="dx-tabs" role="tablist" aria-label="Theme whose colors are edited">
          {(['dark', 'light'] as const).map((t) => (
            <Button key={t} variant="ghost" role="tab" aria-selected={editTheme === t} data-active={editTheme === t} onClick={() => setEditTheme(t)}>
              {t === 'dark' ? 'Islands Dark colors' : 'Islands Light colors'}{cfg.theme === t ? ' (active)' : ''}
            </Button>
          ))}
        </div>
        {CATEGORY_IDS.map((c) => <CategoryCard key={c} cat={c} style={cfg.styles[c]} theme={editTheme} cfg={cfg} />)}
      </Section>
    </div>
  );
}
