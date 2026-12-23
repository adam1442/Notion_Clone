import type { XamlAttribute, XamlElement } from '../parser/types';

/**
 * Grid shorthand (`ColumnDefinitions="1*, 2*, Auto, *, 300"`, .NET 10). Mirrors dotnet/wpf `ColumnDefinitionCollectionConverter`:
 * tokens are separated by a comma or whitespace (invariant culture), every token goes through `GridLengthConverter.FromString`
 * (`Auto`, `*`, `N*`, `N`, `Npx|in|cm|pt`, case-insensitive, non-negative, finite). Empty tokens (`*,,*`, trailing comma) are errors.
 */
export interface GridLengthToken {
  text: string;
  /** Offsets inside the parsed string (add the value start for document offsets). */
  start: number;
  end: number;
  kind: 'auto' | 'star' | 'pixel';
  value: number;
  unit?: string;
}

export type GridListResult =
  | { ok: true; tokens: GridLengthToken[] }
  | { ok: false; error: string; start: number; end: number; tokens: GridLengthToken[] };

const NUM = String.raw`\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const STAR_RE = new RegExp(`^(${NUM})?\\*$`);
const ABS_RE = new RegExp(`^(${NUM})(px|in|cm|pt)?$`, 'i');

export function parseGridLengthToken(text: string): Omit<GridLengthToken, 'start' | 'end' | 'text'> | string {
  if (/^auto$/i.test(text)) return { kind: 'auto', value: 1 };
  let m = STAR_RE.exec(text);
  if (m) {
    const v = m[1] === undefined ? 1 : Number(m[1]);
    return Number.isFinite(v) ? { kind: 'star', value: v } : `'${text}' is not a finite number.`;
  }
  m = ABS_RE.exec(text);
  if (m) {
    const v = Number(m[1]);
    return Number.isFinite(v) ? { kind: 'pixel', value: v, ...(m[2] ? { unit: m[2].toLowerCase() } : {}) } : `'${text}' is not a finite number.`;
  }
  if (/^-/.test(text)) return `'${text}': a grid length cannot be negative.`;
  return `'${text}' is not a valid grid length. Use Auto, *, 2* or a number (optionally with px, in, cm or pt).`;
}

export function parseGridLengthList(s: string): GridListResult {
  const tokens: GridLengthToken[] = [];
  const re = /([^,\s]+)|(,)/g;
  let m: RegExpExecArray | null;
  let afterComma = true; // start counts like "just after a separator"
  let sawToken = false; // a token since the last comma
  let lastComma = -1;
  while ((m = re.exec(s))) {
    if (m[2]) {
      if (!sawToken) return { ok: false, error: 'Empty entry: two separators in a row or a leading comma.', start: m.index, end: m.index + 1, tokens };
      sawToken = false;
      afterComma = true;
      lastComma = m.index;
      continue;
    }
    const text = m[1];
    const r = parseGridLengthToken(text);
    if (typeof r === 'string') return { ok: false, error: r, start: m.index, end: m.index + text.length, tokens };
    tokens.push({ text, start: m.index, end: m.index + text.length, ...r });
    sawToken = true;
    afterComma = false;
  }
  void afterComma;
  if (lastComma >= 0 && !sawToken) return { ok: false, error: 'Trailing comma: the last entry is empty.', start: lastComma, end: lastComma + 1, tokens };
  return { ok: true, tokens };
}

/** Normalised text of a token (`auto` → `Auto`, `1*` → `*`). */
export const normalizeLength = (t: GridLengthToken): string => (t.kind === 'auto' ? 'Auto' : t.kind === 'star' && t.value === 1 ? '*' : t.text);

export type GridAxis = 'Row' | 'Column';

export interface GridDefinitions {
  /** `none`: nothing declared (one implicit cell); `both`: attribute AND property element (duplicate-property error in WPF). */
  form: 'none' | 'attribute' | 'elements' | 'both';
  /** Number of definitions; -1 when it cannot be known statically (markup extension, invalid string). */
  count: number;
  /** Length strings (`*`, `Auto`, `100`) per definition (`*` for a definition without Width/Height). */
  lengths: string[];
  attr?: XamlAttribute;
  element?: XamlElement;
  /** Only plain `RowDefinition`/`ColumnDefinition` children without markup lengths. */
  simple: boolean;
}

/** One helper for every feature that needs a Grid's rows/columns: diagnostics, refactorings, outline, completion. */
export function gridDefinitionsOf(grid: XamlElement, axis: GridAxis): GridDefinitions {
  const name = `${axis}Definitions`;
  const attr = grid.attributes.find((a) => a.name.full === name);
  const element = grid.children.find((c) => c.isPropertyElement && c.propName === name);
  const out: GridDefinitions = { form: attr && element ? 'both' : attr ? 'attribute' : element ? 'elements' : 'none', count: 0, lengths: [], attr, element, simple: true };
  if (attr) {
    const v = attr.value.trim();
    if (v.startsWith('{')) {
      out.count = -1;
      out.simple = false;
    } else {
      const r = parseGridLengthList(v);
      if (r.ok) {
        out.count = r.tokens.length;
        out.lengths = r.tokens.map(normalizeLength);
      } else {
        out.count = -1;
        out.simple = false;
      }
    }
  }
  if (element && !attr) {
    const lenAttr = axis === 'Row' ? 'Height' : 'Width';
    for (const c of element.children) {
      if (c.isPropertyElement || c.name.local !== `${axis}Definition`) {
        out.simple = false;
        out.count = -1;
        continue;
      }
      const l = c.attributes.find((a) => a.name.full === lenAttr)?.value.trim();
      if (l?.startsWith('{')) out.simple = false;
      out.lengths.push(l ? l : '*');
      if (out.count >= 0) out.count++;
    }
  }
  return out;
}

/** Equivalent expanded XML of a shorthand list (hover / refactoring preview). */
export function expandedXml(axis: GridAxis, lengths: readonly string[], indent = '  '): string {
  const attr = axis === 'Row' ? 'Height' : 'Width';
  return [`<Grid.${axis}Definitions>`, ...lengths.map((l) => `${indent}<${axis}Definition ${attr}="${l}" />`), `</Grid.${axis}Definitions>`].join('\n');
}
