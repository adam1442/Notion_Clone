import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from '../../../scripts/lib/color';
import { CALLOUT_VARIANTS, TONES } from '@/core/editor/tones';

/**
 * The palette lives only in tones.css; this test reads it back and enforces WCAG AA so a colour
 * tweak that breaks contrast fails CI. Surfaces come from styles/themes.css.
 */
const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');
const tones = read('src/features/editor/tones.css');
const themes = read('src/styles/themes.css');

function block(css: string, selector: RegExp): string {
  const match = selector.exec(css);
  if (!match) throw new Error(`missing block ${selector}`);
  const start = css.indexOf('{', match.index) + 1;
  return css.slice(start, css.indexOf('\n}', start));
}

function vars(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g))
    out[m[1] ?? ''] = m[2] ?? '';
  return out;
}

const themeBlocks = {
  light: {
    tones: block(tones, /:root,\s*\n\[data-theme='light'\]/),
    themes: block(themes, /:root,\s*\n\[data-theme='light'\]/),
  },
  dark: {
    tones: block(tones, /\[data-theme='dark'\]\s*\{/),
    themes: block(themes, /\[data-theme='dark'\]\s*\{/),
  },
} as const;

describe.each(['light', 'dark'] as const)('editor palette (%s)', (theme) => {
  const t = vars(themeBlocks[theme].tones);
  const base = vars(themeBlocks[theme].themes);
  const textPrimary = base['neutral-12'] ?? '';
  const surfaceApp = base['neutral-1'] ?? '';
  const surfaceRaised = theme === 'light' ? '#ffffff' : '#211f1d';
  const surfaceSunken = base['neutral-2'] ?? '';

  it('defines every tone and callout variant', () => {
    for (const tone of TONES) {
      expect(t[`tone-${tone}-bg`], tone).toBeTruthy();
      expect(t[`tone-${tone}-fg`], tone).toBeTruthy();
    }
    expect(CALLOUT_VARIANTS.every((v) => (TONES as readonly string[]).includes(v))).toBe(true);
  });

  it.each(TONES)('highlight and callout: text on the %s background is AA', (tone) => {
    expect(contrast(textPrimary, t[`tone-${tone}-bg`] ?? '')).toBeGreaterThanOrEqual(4.5);
  });

  it.each(TONES)('coloured %s text is AA on the app, raised and tone surfaces', (tone) => {
    const fg = t[`tone-${tone}-fg`] ?? '';
    expect(contrast(fg, surfaceApp)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fg, surfaceRaised)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fg, t[`tone-${tone}-bg`] ?? '')).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['keyword', 'string', 'number', 'comment', 'function', 'attr', 'builtin'])(
    'code token %s is AA on the code surface',
    (token) => {
      expect(contrast(t[`code-${token}`] ?? '', surfaceSunken)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
