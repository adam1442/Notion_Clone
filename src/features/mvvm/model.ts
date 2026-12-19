import { CsIndex } from '@/features/xaml/project/csindex/csIndex';
import type { CsFileInfo, CsMember, CsType } from '@/features/xaml/project/csindex/types';
import { lex } from '@/features/postfix/csLex';
import { lineStartOf, type Edit, type RefactorCtx } from './text';

/** A member declaration: `start` = first character of its docs/attributes, `leadEnd` = first modifier, `end` = after `;` / `}`. */
export interface Span { member: CsMember; start: number; end: number; leadEnd: number }
export interface Parsed { ctx: RefactorCtx; info: CsFileInfo; masked: string; types: CsType[] }

let last: { text: string; path: string; info: CsFileInfo; masked: string } | null = null;

export function parseCtx(ctx: RefactorCtx): Parsed | null {
  if (last && last.path === ctx.path && last.text === ctx.text) return { ctx, info: last.info, masked: last.masked, types: last.info.types };
  const ix = new CsIndex();
  const path = ctx.path || 'Untitled.cs';
  ix.setFile(path, ctx.text, '1');
  const info = ix.fileInfo(path);
  if (!info) return null;
  const masked = lex(ctx.text).masked;
  last = { text: ctx.text, path: ctx.path, info, masked };
  return { ctx, info, masked, types: info.types };
}

export function enclosingType(p: Parsed, off: number): CsType | undefined {
  let best: CsType | undefined;
  for (const t of p.types) if (t.bodyStart >= 0 && t.nameStart <= off && off <= t.bodyEnd && (!best || t.nameStart > best.nameStart)) best = t;
  return best;
}

export function matchFwd(masked: string, open: number): number {
  const oc = masked[open];
  const cc = oc === '(' ? ')' : oc === '[' ? ']' : '}';
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    if (masked[i] === oc) depth++;
    else if (masked[i] === cc && --depth === 0) return i;
  }
  return -1;
}

/** End of the member declaration that has its name ending at `from`. */
function declEnd(masked: string, from: number): number {
  let depth = 0;
  let init = false;
  for (let i = from; i < masked.length; i++) {
    const c = masked[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth <= 0) {
      if (c === ';') return i + 1;
      if (c === '=' && masked[i + 1] === '>') init = true;
      else if (c === '=' && masked[i + 1] !== '=') init = true;
      else if (c === '{') {
        const close = matchFwd(masked, i);
        if (close < 0) return masked.length;
        if (init) { i = close; continue; }
        let k = close + 1;
        while (k < masked.length && /\s/.test(masked[k])) k++;
        if (masked[k] === '=' && masked[k + 1] !== '=' && masked[k + 1] !== '>') { init = true; i = k; continue; }
        return close + 1;
      }
    }
  }
  return masked.length;
}

function leadEndOf(p: Parsed, start: number): number {
  const t = p.ctx.text;
  let i = start;
  for (;;) {
    while (i < t.length && /\s/.test(t[i])) i++;
    if (t.startsWith('//', i)) { const nl = t.indexOf('\n', i); i = nl < 0 ? t.length : nl + 1; continue; }
    if (t.startsWith('/*', i)) { const e = t.indexOf('*/', i + 2); i = e < 0 ? t.length : e + 2; continue; }
    if (t[i] === '[') { const c = matchFwd(p.masked, i); if (c < 0) break; i = c + 1; continue; }
    break;
  }
  return i;
}

const KINDS = new Set(['property', 'field', 'method', 'ctor', 'event', 'indexer']);

export function spansOf(p: Parsed, type: CsType): Span[] {
  const t = p.ctx.text;
  const members = type.members.filter((m) => m.source === 'declared' && KINDS.has(m.kind)).sort((a, b) => a.nameStart - b.nameStart);
  const nested = p.types.filter((n) => n.parentFull === type.fullName && n.bodyEnd > 0);
  const out: Span[] = [];
  let prevEnd = type.bodyStart + 1;
  for (const m of members) {
    let floor = prevEnd;
    for (const n of nested) if (n.bodyEnd < m.nameStart && n.bodyEnd + 1 > floor) floor = n.bodyEnd + 1;
    let s = Math.min(floor, m.nameStart);
    while (s < m.nameStart && /\s/.test(t[s])) s++;
    const end = declEnd(p.masked, m.nameEnd);
    out.push({ member: m, start: s, end, leadEnd: Math.min(leadEndOf(p, s), m.nameStart) });
    prevEnd = Math.max(prevEnd, end);
  }
  return out;
}

export const declaredMembers = (type: CsType): CsMember[] => type.members.filter((m) => m.source === 'declared');
export const hasAttr = (attrs: readonly { name: string }[], ...names: string[]): boolean => attrs.some((a) => names.includes(a.name));
export const parentsOf = (p: Parsed, type: CsType): CsType[] => {
  const out: CsType[] = [];
  for (let t: CsType | undefined = p.types.find((x) => x.fullName === type.parentFull && type.parentFull !== type.ns); t; t = p.types.find((x) => x.fullName === t?.parentFull && t.parentFull !== t.ns)) out.push(t);
  return out;
};

/** Lead of a member split into doc/comment lines and attribute groups. */
export function splitLead(p: Parsed, sp: Span): { docs: string[]; attrs: string[] } {
  const t = p.ctx.text;
  const docs: string[] = [];
  const attrs: string[] = [];
  let i = sp.start;
  const stop = sp.leadEnd;
  while (i < stop) {
    while (i < stop && /\s/.test(t[i])) i++;
    if (i >= stop) break;
    if (t.startsWith('//', i)) { const nl = t.indexOf('\n', i); const e = nl < 0 || nl > stop ? stop : nl; docs.push(t.slice(i, e).trimEnd()); i = e; }
    else if (t.startsWith('/*', i)) { const e = Math.min(stop, (t.indexOf('*/', i + 2) + 2) || stop); docs.push(t.slice(i, e)); i = e; }
    else if (t[i] === '[') { const c = matchFwd(p.masked, i); if (c < 0) break; attrs.push(t.slice(i, c + 1)); i = c + 1; }
    else break;
  }
  return { docs, attrs };
}

// ---- insertion helpers -----------------------------------------------------------------------------------------------------

/** Inserts `block` (tab-authored, already formatted) before the closing brace of `type`, with a separating blank line. */
export function appendToBody(p: Parsed, type: CsType, formatted: string): Edit {
  const t = p.ctx.text;
  const eol = p.ctx.eol;
  const b = type.bodyEnd;
  const ls = lineStartOf(t, b);
  if (t.slice(ls, b).trim() === '') {
    const before = t.slice(0, ls);
    const blank = !(/\{\s*$/.test(before) || /\n[ \t]*\r?\n$/.test(before));
    return { start: ls, end: ls, text: (blank ? eol : '') + formatted + eol };
  }
  const typeIndent = /^[ \t]*/.exec(t.slice(lineStartOf(t, type.nameStart)))?.[0] ?? '';
  return { start: b, end: b, text: eol + formatted + eol + typeIndent };
}

export function memberIndent(p: Parsed, type: CsType): string {
  const t = p.ctx.text;
  const first = spansOf(p, type)[0];
  if (first) return /^[ \t]*/.exec(t.slice(lineStartOf(t, first.start)))?.[0] ?? p.ctx.indent;
  return (/^[ \t]*/.exec(t.slice(lineStartOf(t, type.nameStart)))?.[0] ?? '') + p.ctx.indent;
}

const IMPLICIT = new Set(['System', 'System.Collections.Generic', 'System.IO', 'System.Linq', 'System.Net.Http', 'System.Threading', 'System.Threading.Tasks']);
const rank = (ns: string): number => (ns === 'System' || ns.startsWith('System.') ? 0 : 1);
const cmpNs = (a: string, b: string): number => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);

export function addUsings(p: Parsed, names: readonly string[]): Edit[] {
  const { ctx, info } = p;
  const have = new Set(info.usings.filter((u) => !u.alias && !u.isStatic).map((u) => u.ns));
  const missing = [...new Set(names)].filter((n) => !have.has(n) && !(ctx.implicitUsings && IMPLICIT.has(n))).sort(cmpNs);
  if (!missing.length) return [];
  const t = ctx.text;
  const plain = info.usings.filter((u) => !u.alias && !u.isStatic && !u.isGlobal);
  const edits: Edit[] = [];
  for (const ns of missing) {
    const line = `using ${ns};${ctx.eol}`;
    const after = plain.find((u) => cmpNs(u.ns, ns) > 0);
    if (after) { const at = lineStartOf(t, after.start); edits.push({ start: at, end: at, text: (/^[ \t]*/.exec(t.slice(at))?.[0] ?? '') + line }); continue; }
    const last = plain[plain.length - 1] ?? info.usings[info.usings.length - 1];
    if (last) { const nl = t.indexOf('\n', last.end); const at = nl < 0 ? t.length : nl + 1; edits.push({ start: at, end: at, text: (nl < 0 ? ctx.eol : '') + (/^[ \t]*/.exec(t.slice(lineStartOf(t, last.start)))?.[0] ?? '') + line }); continue; }
    const m = /^[ \t]*(?:\[|namespace\b|(?:public|internal|static|sealed|abstract|partial|class|record|struct|interface|enum)\b)/m.exec(p.masked);
    const at = m ? m.index : 0;
    edits.push({ start: at, end: at, text: `${line}${ctx.eol}` });
  }
  return edits;
}

/** Inserts `partial` before the type keyword of `type` and every non-partial enclosing type. */
export function partialEdits(p: Parsed, type: CsType): Edit[] {
  const edits: Edit[] = [];
  for (const t of [type, ...parentsOf(p, type)]) {
    if (t.isPartial) continue;
    let from = t.nameStart;
    while (from > 0 && !';{}'.includes(p.masked[from - 1])) from--;
    const seg = p.masked.slice(from, t.nameStart);
    const ms = [...seg.matchAll(/\b(record\s+(?:class|struct)|class|struct|record|interface)\b/g)];
    const m = ms[ms.length - 1];
    if (m && m.index !== undefined) edits.push({ start: from + m.index, end: from + m.index, text: 'partial ' });
  }
  return edits;
}

/** Appends `, Name` / ` : Name` to the base list (before a `where` clause). */
export function addBase(p: Parsed, type: CsType, name: string): Edit {
  const header = p.masked.slice(type.nameEnd, type.bodyStart);
  const w = header.search(/\bwhere\b/);
  let pos = w >= 0 ? type.nameEnd + w : type.bodyStart;
  while (pos > type.nameEnd && /\s/.test(p.ctx.text[pos - 1])) pos--;
  return { start: pos, end: pos, text: type.bases.length ? `, ${name}` : ` : ${name}` };
}
