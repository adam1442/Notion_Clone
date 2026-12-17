import { getDiagConfig } from '../config';
import type { CategoryId } from '../types';

/**
 * Overview-ruler and minimap mark colors are theme colors in Monaco (canvas, not CSS). `themes.ts` merges the result
 * into every theme it defines; with default settings the object is empty, so nothing changes.
 */
const MAP: readonly (readonly [CategoryId, string, string])[] = [
  ['error', 'editorOverviewRuler.errorForeground', 'minimap.errorHighlight'],
  ['warning', 'editorOverviewRuler.warningForeground', 'minimap.warningHighlight'],
  ['info', 'editorOverviewRuler.infoForeground', 'minimap.infoHighlight'],
];
const OFF = '#00000000';

export function diagnosticThemeColors(): Record<string, string> {
  const cfg = getDiagConfig();
  const out: Record<string, string> = {};
  for (const [cat, ruler, minimap] of MAP) {
    const st = cfg.styles[cat];
    const custom = st[cfg.theme].overview;
    if (!st.overview) out[ruler] = OFF;
    else if (custom) out[ruler] = custom;
    if (!st.minimap) out[minimap] = OFF;
    else if (custom) out[minimap] = custom;
  }
  return out;
}
