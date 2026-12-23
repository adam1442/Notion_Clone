import { elementAt } from '../../parser/queries';
import type { XamlElement } from '../../parser/types';
import { gridDefinitionsOf, normalizeLength, parseGridLengthList } from '../../service/gridLength';
import { wpfMajorFromTfms } from '../../service/wpfVersion';
import { appendInto } from './resources';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { indentOf } from './util';

function gridAt(ctx: RefCtx): XamlElement | null {
  for (let e = elementAt(ctx.doc, ctx.start); e; e = e.parent) if (e.name.local === 'Grid' && !e.isPropertyElement && !e.selfClosing) return e;
  return null;
}

const defsOf = (grid: XamlElement, kind: 'Row' | 'Column'): XamlElement | undefined => grid.children.find((c) => c.isPropertyElement && c.propName === `${kind}Definitions`);
const intAttr = (el: XamlElement, name: string): number => {
  const v = el.attributes.find((a) => a.name.full === name)?.value.trim();
  return v && /^\d+$/.test(v) ? parseInt(v, 10) : 0;
};

/** Number of rows/columns the children need (`Grid.Row` + `Grid.RowSpan`). */
function needed(grid: XamlElement, kind: 'Row' | 'Column'): number {
  let max = 0;
  for (const c of grid.children) {
    if (c.isPropertyElement) continue;
    const idx = intAttr(c, `Grid.${kind}`);
    const span = Math.max(1, intAttr(c, `Grid.${kind}Span`));
    max = Math.max(max, idx + span);
  }
  return max;
}

function missingCount(grid: XamlElement, kind: 'Row' | 'Column'): number {
  const need = needed(grid, kind);
  if (need <= 1) return 0;
  const d = gridDefinitionsOf(grid, kind);
  if (d.form === 'both' || d.count < 0) return 0;
  return Math.max(0, need - d.count);
}

/** Shorthand (`ColumnDefinitions="*,*"`) instead of `<Grid.ColumnDefinitions>`: setting, then the project's TFM (`auto` = net10+). */
export function useGridShorthand(ctx: RefCtx): boolean {
  const pref = ctx.settings.preferGridShorthand ?? 'auto';
  if (pref === 'always') return true;
  if (pref === 'never') return false;
  const major = ctx.project?.info.tfms ? wpfMajorFromTfms(ctx.project.info.tfms) : undefined;
  return major !== undefined && major >= 10;
}

const attrInsert = (grid: XamlElement, kind: 'Row' | 'Column', ctx: RefCtx, lengths: string[]): Change => ({ path: ctx.path, start: grid.name.range.end, end: grid.name.range.end, text: ` ${kind}Definitions="${lengths.join(',')}"` });

function definitionLines(kind: 'Row' | 'Column', lengths: string[], unit: string): string[] {
  const attr = kind === 'Row' ? 'Height' : 'Width';
  return [`<Grid.${kind}Definitions>`, ...lengths.map((l) => `${unit}<${kind}Definition ${attr}="${l}" />`), `</Grid.${kind}Definitions>`];
}

function block(ctx: RefCtx, grid: XamlElement, lines: string[]): Change {
  const ind = indentOf(ctx.text, grid.range.start) + ctx.unit;
  return { path: ctx.path, start: grid.startTag.end, end: grid.startTag.end, text: lines.map((l) => `${ctx.eol}${ind}${l}`).join('') };
}

export const ADD_MISSING_GRID_DEFS: RefactorAction = {
  id: 'xaml.addMissingGridDefinitions',
  title: 'Add missing Row/Column definitions',
  kind: 'quickfix',
  available(ctx) {
    const g = gridAt(ctx);
    return !!g && (missingCount(g, 'Row') > 0 || missingCount(g, 'Column') > 0);
  },
  plan(ctx): Plan | null {
    const g = gridAt(ctx);
    if (!g) return null;
    const len = ctx.settings.gridDefaultLength || '*';
    const t = { path: ctx.path, text: ctx.text, doc: ctx.doc };
    const changes: Change[] = [];
    const fresh: string[] = [];
    for (const kind of ['Row', 'Column'] as const) {
      const n = missingCount(g, kind);
      if (!n) continue;
      const existing = defsOf(g, kind);
      const dd = gridDefinitionsOf(g, kind);
      const lengths = Array(n).fill(len) as string[];
      if (dd.form === 'attribute' && dd.attr) {
        changes.push({ path: ctx.path, start: dd.attr.valueRange.start, end: dd.attr.valueRange.end, text: `${dd.attr.raw.trim()},${lengths.join(',')}` });
        continue;
      }
      if (!existing && useGridShorthand(ctx)) {
        changes.push(attrInsert(g, kind, ctx, Array(needed(g, kind)).fill(len) as string[]));
        continue;
      }
      const attr = kind === 'Row' ? 'Height' : 'Width';
      if (existing) changes.push(...appendInto(t, existing, lengths.map((l) => `<${kind}Definition ${attr}="${l}" />`), ctx.eol, ctx.unit));
      else fresh.push(...definitionLines(kind, Array(needed(g, kind)).fill(len) as string[], ctx.unit));
    }
    if (fresh.length) changes.push(block(ctx, g, fresh));
    return { changes, message: 'Added Grid definitions' };
  },
};

const LENGTH = /^(?:auto|\*|\d*\.?\d*\*|\d+(?:\.\d+)?)$/i;

export function parseLengths(spec: string): string[] | null {
  const s = spec.trim();
  if (!s) return [];
  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return n >= 1 && n <= 64 ? (Array(n).fill('*') as string[]) : null;
  }
  const parts = s.split(/[\s,]+/).filter(Boolean);
  if (!parts.every((p) => LENGTH.test(p))) return null;
  return parts.map((p) => (/^auto$/i.test(p) ? 'Auto' : p.replace(/^1\*$/, '*')));
}

export const INSERT_GRID_DEFS: RefactorAction = {
  id: 'xaml.insertGridDefinitions',
  title: 'Insert Row/Column definitions…',
  kind: 'refactor.rewrite',
  available(ctx) {
    const g = gridAt(ctx);
    return !!g && (gridDefinitionsOf(g, 'Row').form === 'none' || gridDefinitionsOf(g, 'Column').form === 'none');
  },
  async plan(ctx, io): Promise<Plan | null> {
    const g = gridAt(ctx);
    if (!g) return null;
    const valid = (v: string): string | null => (parseLengths(v) ? null : 'Use a count (3) or lengths like Auto,*,100,2*');
    const lines: string[] = [];
    const shorthand: Change[] = [];
    for (const kind of ['Row', 'Column'] as const) {
      if (gridDefinitionsOf(g, kind).form !== 'none') continue;
      const spec = await io.ask({ title: 'Insert Grid definitions', label: `${kind}s (count or Auto,*,100…; empty = none)`, initial: kind === 'Row' ? 'Auto,*' : '*,*', validate: (v) => (v === '' ? null : valid(v)) });
      if (spec === null) return null;
      const lengths = parseLengths(spec) ?? [];
      if (!lengths.length) continue;
      if (useGridShorthand(ctx)) shorthand.push(attrInsert(g, kind === 'Row' ? 'Row' : 'Column', ctx, lengths));
      else lines.push(...definitionLines(kind, lengths, ctx.unit));
    }
    const changes = [...(lines.length ? [block(ctx, g, lines)] : []), ...shorthand];
    return changes.length ? { changes, message: 'Inserted Grid definitions' } : null;
  },
};

function oddLengths(ctx: RefCtx): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = [];
  for (const el of ctx.doc.elements) {
    if (el.name.local !== 'RowDefinition' && el.name.local !== 'ColumnDefinition') continue;
    for (const a of el.attributes) {
      if (!/^(?:Height|Width|MinHeight|MinWidth|MaxHeight|MaxWidth)$/.test(a.name.full)) continue;
      const v = a.raw.trim();
      const fixed = /^auto$/i.test(v) ? 'Auto' : /^1\*$/.test(v) ? '*' : v;
      if (fixed !== v) out.push({ start: a.valueRange.start, end: a.valueRange.end, text: fixed });
    }
  }
  return out;
}

export const NORMALIZE_GRID_LENGTHS: RefactorAction = {
  id: 'xaml.normalizeGridLengths',
  title: 'Normalize Grid lengths (1* → *, auto → Auto)',
  kind: 'refactor.rewrite',
  available: (ctx) => oddLengths(ctx).length > 0,
  plan: (ctx) => ({ changes: oddLengths(ctx).map((c) => ({ path: ctx.path, ...c })), message: 'Normalized Grid lengths' }),
};

// ───────── shorthand <-> expanded (W2) ─────────
const AXES = ['Column', 'Row'] as const;
const anyGridAt = (ctx: RefCtx): XamlElement | null => {
  for (let e = elementAt(ctx.doc, ctx.start); e; e = e.parent) if (e.name.local === 'Grid' && !e.isPropertyElement) return e;
  return null;
};

/** Why `<Grid.ColumnDefinitions>` cannot become a string (the converter only sets Width/Height), or null when it can. */
function notConvertible(ctx: RefCtx, grid: XamlElement, axis: 'Row' | 'Column'): string | null {
  const d = gridDefinitionsOf(grid, axis);
  const el = d.element;
  if (!el) return null;
  if (d.form === 'both') return `${axis}Definitions is set twice (attribute and element): remove one first.`;
  const len = axis === 'Row' ? 'Height' : 'Width';
  if (!d.simple || d.count < 1) return `${axis}Definitions contains something other than plain ${axis}Definition elements.`;
  if (ctx.text.slice(el.startTag.end, el.endTag?.start ?? el.range.end).includes('<!--')) return `${axis}Definitions contains comments that would be lost.`;
  for (const c of el.children) {
    const extra = c.attributes.find((a) => a.name.full !== len);
    if (extra) return `A ${axis}Definition uses '${extra.name.full}' — the shorthand only supports ${len} (no x:Name, Min/Max, SharedSizeGroup, Style…).`;
    if (c.children.length) return `A ${axis}Definition has child elements.`;
  }
  if (d.lengths.some((l) => !parseGridLengthList(l).ok)) return `A ${axis}Definition has a length that is not valid in the shorthand.`;
  return null;
}

const lineStart = (text: string, at: number): number => {
  let i = at;
  while (i > 0 && (text[i - 1] === ' ' || text[i - 1] === '\t')) i--;
  return i > 0 && text[i - 1] === '\n' ? (i > 1 && text[i - 2] === '\r' ? i - 2 : i - 1) : at;
};

export const GRID_TO_SHORTHAND: RefactorAction = {
  id: 'xaml.gridToShorthand',
  title: 'Convert Grid definitions to shorthand (.NET 10)',
  kind: 'refactor.rewrite',
  available(ctx) {
    const g = anyGridAt(ctx);
    return !!g && !g.selfClosing && AXES.some((a) => gridDefinitionsOf(g, a).form === 'elements' && !notConvertible(ctx, g, a));
  },
  explain(ctx) {
    const g = anyGridAt(ctx);
    if (!g || g.selfClosing) return null;
    for (const a of AXES) if (gridDefinitionsOf(g, a).form === 'elements') { const why = notConvertible(ctx, g, a); if (why) return why; }
    return null;
  },
  plan(ctx): Plan | null {
    const g = anyGridAt(ctx);
    if (!g) return null;
    const changes: Change[] = [];
    const warnings: string[] = [];
    for (const axis of AXES) {
      const d = gridDefinitionsOf(g, axis);
      if (d.form !== 'elements' || !d.element) continue;
      const why = notConvertible(ctx, g, axis);
      if (why) { warnings.push(why); continue; }
      const parsed = parseGridLengthList(d.lengths.join(','));
      const lengths = parsed.ok ? parsed.tokens.map(normalizeLength) : d.lengths;
      changes.push(attrInsert(g, axis, ctx, lengths.map((l) => l)));
      changes.push({ path: ctx.path, start: lineStart(ctx.text, d.element.range.start), end: d.element.range.end, text: '' });
    }
    return changes.length ? { changes, message: 'Converted Grid definitions to the shorthand', warnings } : { changes: [], warnings };
  },
};

export const EXPAND_GRID_SHORTHAND: RefactorAction = {
  id: 'xaml.gridExpandShorthand',
  title: 'Expand shorthand Grid definitions',
  kind: 'refactor.rewrite',
  available(ctx) {
    const g = anyGridAt(ctx);
    return !!g && AXES.some((a) => { const d = gridDefinitionsOf(g, a); return d.form === 'attribute' && d.count > 0; });
  },
  plan(ctx): Plan | null {
    const g = anyGridAt(ctx);
    if (!g) return null;
    const lines: string[] = [];
    const changes: Change[] = [];
    for (const axis of ['Row', 'Column'] as const) {
      const d = gridDefinitionsOf(g, axis);
      if (d.form !== 'attribute' || !d.attr || d.count < 1) continue;
      lines.push(...definitionLines(axis, d.lengths, ctx.unit));
      changes.push({ path: ctx.path, start: ctx.text.slice(0, d.attr.fullRange.start).replace(/[ \t\r\n]+$/, '').length, end: d.attr.fullRange.end, text: '' });
    }
    if (!lines.length) return null;
    const ind = indentOf(ctx.text, g.range.start) + ctx.unit;
    const body = lines.map((l) => `${ctx.eol}${ind}${l}`).join('');
    if (g.selfClosing) changes.push({ path: ctx.path, start: g.startTag.end - 2, end: g.startTag.end, text: `>${body}${ctx.eol}${indentOf(ctx.text, g.range.start)}</${g.name.full}>` });
    else changes.push({ path: ctx.path, start: g.startTag.end, end: g.startTag.end, text: body });
    return { changes, message: 'Expanded Grid definitions' };
  },
};
