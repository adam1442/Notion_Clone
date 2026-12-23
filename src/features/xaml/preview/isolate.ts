import { parseXaml } from '../parser/parse';
import { elementAt } from '../parser/queries';
import type { XamlElement } from '../parser/types';
import type { ElementInfo, HostError, SourceSpan } from './protocol';

/**
 * “Isolate element” (W4 / WP-C): re-render ONE element as the document root. The text sent to the host is the original text with every
 * character outside the element replaced by whitespace (newlines kept), so all line/column positions of the host's source map stay valid
 * — except on the element's own start-tag line where the inherited `xmlns` declarations are inserted (`shift`, undone by `unshiftSpan`).
 *
 *  • inherited `xmlns` / `xmlns:x` declarations of every ancestor are copied (nearest wins, own declarations win over all);
 *  • `mc:Ignorable` of an ancestor is copied when the element has none (so `d:` design-time attributes keep being ignored);
 *  • `x:Class` / `x:ClassModifier` / `x:Subclass` on the element are blanked out (a subtree is not the code-behind class);
 *  • a property element (`Grid.RowDefinitions`) isolates its owner; the document root cannot be isolated (nothing to do).
 */
export interface IsolateShift { line: number; col: number; len: number }
export type IsolatePlan =
  | { ok: true; text: string; shift: IsolateShift | null; element: { type: string; startLine: number; startCol: number }; startOffset: number }
  | { ok: false; reason: 'root' | 'none' | 'parse' };

const XAML_NS = 'http://schemas.microsoft.com/winfx/2006/xaml';

function lineCol(text: string, offset: number): { line: number; col: number; lineStart: number } {
  let line = 1;
  let ls = 0;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) { line++; ls = i + 1; }
  return { line, col: offset - ls + 1, lineStart: ls };
}

export function planIsolate(text: string, offset: number): IsolatePlan {
  let el: XamlElement | null;
  try {
    el = elementAt(parseXaml(text, 0), offset);
  } catch {
    return { ok: false, reason: 'parse' };
  }
  while (el?.isPropertyElement) el = el.parent;
  if (!el) return { ok: false, reason: 'none' };
  if (!el.parent) return { ok: false, reason: 'root' };

  // namespaces visible at the element
  const own = new Set(el.attributes.filter((a) => a.isNamespaceDecl).map((a) => a.name.full));
  const inherited: string[] = [];
  const declared = new Map<string, string>(); // name.full → value (own + inherited)
  for (const a of el.attributes) if (a.isNamespaceDecl) declared.set(a.name.full, a.value);
  for (let p: XamlElement | null = el.parent; p; p = p.parent) {
    for (const a of p.attributes) {
      if (!a.isNamespaceDecl || own.has(a.name.full) || declared.has(a.name.full)) continue;
      declared.set(a.name.full, a.value);
      inherited.push(`${a.name.full}=${a.quote || '"'}${a.value}${a.quote || '"'}`);
    }
  }
  const hasIgnorable = el.attributes.some((a) => a.name.local === 'Ignorable');
  if (!hasIgnorable) {
    for (let p: XamlElement | null = el.parent; p; p = p.parent) {
      const ig = p.attributes.find((a) => a.name.local === 'Ignorable' && a.name.prefix);
      if (ig && declared.has(`xmlns:${ig.name.prefix}`)) {
        inherited.push(`${ig.name.full}="${ig.value}"`);
        break;
      }
    }
  }

  const start = el.range.start;
  const end = el.range.end;
  const startPos = lineCol(text, start);
  const xPrefixes = [...declared].filter(([, v]) => v === XAML_NS).map(([k]) => k.replace(/^xmlns:/, ''));
  const blank = el.attributes.filter((a) => !!a.name.prefix && xPrefixes.includes(a.name.prefix) && ['Class', 'ClassModifier', 'Subclass'].includes(a.name.local));

  let body = text.slice(start, end);
  for (const a of blank) {
    const s = a.fullRange.start - start;
    const e = a.fullRange.end - start;
    body = body.slice(0, s) + body.slice(s, e).replace(/[^\r\n]/g, ' ') + body.slice(e);
  }
  let shift: IsolateShift | null = null;
  if (inherited.length) {
    const at = el.name.range.end - start; // right after the tag name
    const ins = ` ${inherited.join(' ')}`;
    body = body.slice(0, at) + ins + body.slice(at);
    const p = lineCol(text, el.name.range.end);
    shift = { line: p.line, col: p.col, len: ins.length };
  }
  const pad = '\n'.repeat(startPos.line - 1) + ' '.repeat(startPos.col - 1);
  return { ok: true, text: pad + body, shift, element: { type: el.name.local, startLine: startPos.line, startCol: startPos.col }, startOffset: start };
}

/** Host positions (in the padded text) → positions in the original document. */
export function unshiftPos(line: number, col: number, shift: IsolateShift | null): { line: number; col: number } {
  return shift && line === shift.line && col > shift.col ? { line, col: Math.max(shift.col, col - shift.len) } : { line, col };
}

export function unshiftSpan(s: SourceSpan, shift: IsolateShift | null): SourceSpan {
  if (!shift) return s;
  const a = unshiftPos(s.startLine, s.startCol, shift);
  const b = unshiftPos(s.endLine, s.endCol, shift);
  const t = s.tagEndLine !== undefined && s.tagEndCol !== undefined ? unshiftPos(s.tagEndLine, s.tagEndCol, shift) : null;
  return { ...s, startLine: a.line, startCol: a.col, endLine: b.line, endCol: b.col, ...(t ? { tagEndLine: t.line, tagEndCol: t.col } : {}) };
}

export function unshiftError(e: HostError, shift: IsolateShift | null): HostError {
  if (!shift || !e.line) return e;
  const p = unshiftPos(e.line, e.col ?? 1, shift);
  return { ...e, line: p.line, col: p.col };
}

/** Ancestors of `uid`, root first (`Window › Grid › Button #Save`), cycle- and depth-safe. */
export interface Crumb { uid: string; label: string; type: string }
export function breadcrumbOf(byUid: Map<string, ElementInfo> | undefined, uid: string | null | undefined, maxDepth = 64): Crumb[] {
  if (!byUid || !uid) return [];
  const out: Crumb[] = [];
  const seen = new Set<string>();
  for (let u: string | undefined = uid; u && !seen.has(u) && out.length < maxDepth; ) {
    seen.add(u);
    const e = byUid.get(u);
    if (!e) break;
    out.unshift({ uid: e.uid, type: e.type, label: e.name ? `${e.type}#${e.name}` : e.type });
    u = e.parentUid;
  }
  return out;
}

/** Keeps the first and the last crumbs when the trail is longer than `max` (middle collapsed into one “…” crumb with `uid: ''`). */
export function collapseCrumbs(list: Crumb[], max: number): Crumb[] {
  if (list.length <= max || max < 3) return list;
  const tail = max - 2;
  return [list[0], { uid: '', type: '…', label: '…' }, ...list.slice(list.length - tail)];
}
