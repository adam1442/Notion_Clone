import { elementAt } from '../../parser/queries';
import type { XamlElement } from '../../parser/types';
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
  const have = defsOf(grid, kind)?.children.filter((c) => c.name.local === `${kind}Definition`).length ?? 0;
  return Math.max(0, need - have);
}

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
      const lengths = Array(n).fill(len) as string[];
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
    return !!g && (!defsOf(g, 'Row') || !defsOf(g, 'Column'));
  },
  async plan(ctx, io): Promise<Plan | null> {
    const g = gridAt(ctx);
    if (!g) return null;
    const valid = (v: string): string | null => (parseLengths(v) ? null : 'Use a count (3) or lengths like Auto,*,100,2*');
    const lines: string[] = [];
    for (const kind of ['Row', 'Column'] as const) {
      if (defsOf(g, kind)) continue;
      const spec = await io.ask({ title: 'Insert Grid definitions', label: `${kind}s (count or Auto,*,100…; empty = none)`, initial: kind === 'Row' ? 'Auto,*' : '*,*', validate: (v) => (v === '' ? null : valid(v)) });
      if (spec === null) return null;
      const lengths = parseLengths(spec) ?? [];
      if (lengths.length) lines.push(...definitionLines(kind, lengths, ctx.unit));
    }
    return lines.length ? { changes: [block(ctx, g, lines)], message: 'Inserted Grid definitions' } : null;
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
