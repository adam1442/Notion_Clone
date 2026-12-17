import type { Range } from '../../parser/types';
import { formatWpfColor, parseWpfColor, toHex8, type ParsedColor, type Rgba } from './model';
import { nameForRgba, namedColor } from './named';

export type CsColorKind = 'hex' | 'fromRgb' | 'fromArgb' | 'brushes';

export interface CsColorHit {
  range: Range;
  kind: CsColorKind;
  rgba: Rgba;
  prev: ParsedColor | null;
}

const num = (s: string): number => Math.max(0, Math.min(255, parseInt(s, 10)));

/** Best-effort scan of C# text for WPF color literals (opt-in: `xaml.colors.csharp`). Skips `//` comment lines. */
export function findCsColors(text: string): CsColorHit[] {
  const out: CsColorHit[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const lineStart = offset;
    offset += line.length + 1;
    if (/^\s*\/\//.test(line) || line.length > 600) continue;
    for (const m of line.matchAll(/\bColor\.FromRgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/g)) {
      const s = lineStart + (m.index ?? 0);
      out.push({ kind: 'fromRgb', range: { start: s, end: s + m[0].length }, rgba: { r: num(m[1]), g: num(m[2]), b: num(m[3]), a: 255 }, prev: null });
    }
    for (const m of line.matchAll(/\bColor\.FromArgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/g)) {
      const s = lineStart + (m.index ?? 0);
      out.push({ kind: 'fromArgb', range: { start: s, end: s + m[0].length }, rgba: { a: num(m[1]), r: num(m[2]), g: num(m[3]), b: num(m[4]) }, prev: null });
    }
    for (const m of line.matchAll(/\bBrushes\.([A-Z][A-Za-z]+)\b/g)) {
      const c = namedColor(m[1]);
      if (!c) continue;
      const s = lineStart + (m.index ?? 0);
      out.push({ kind: 'brushes', range: { start: s, end: s + m[0].length }, rgba: { r: c.r, g: c.g, b: c.b, a: c.a }, prev: parseWpfColor(c.name) });
    }
    if (/Color|Brush/.test(line)) {
      for (const m of line.matchAll(/"(#[0-9a-fA-F]{3,8})"/g)) {
        const p = parseWpfColor(m[1]);
        if (!p) continue;
        const s = lineStart + (m.index ?? 0) + 1;
        out.push({ kind: 'hex', range: { start: s, end: s + m[1].length }, rgba: p.rgba, prev: p });
      }
    }
  }
  return out;
}

export function formatCsColor(hit: CsColorHit, c: Rgba): string {
  switch (hit.kind) {
    case 'fromRgb':
      return c.a === 255 ? `Color.FromRgb(${c.r}, ${c.g}, ${c.b})` : `Color.FromArgb(${c.a}, ${c.r}, ${c.g}, ${c.b})`;
    case 'fromArgb':
      return `Color.FromArgb(${c.a}, ${c.r}, ${c.g}, ${c.b})`;
    case 'brushes': {
      const n = nameForRgba(c);
      return n ? `Brushes.${n}` : `new SolidColorBrush(Color.FromRgb(${c.r}, ${c.g}, ${c.b}))`;
    }
    default:
      return hit.prev ? formatWpfColor(c, hit.prev) : toHex8(c);
  }
}
