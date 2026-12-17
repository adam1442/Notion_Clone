import { elementAt, namespaceScope, nodeAt } from '../../parser/queries';
import type { XamlAttribute, XamlElement } from '../../parser/types';
import type { Change, RefCtx } from './types';

export const NS_WPF = 'http://schemas.microsoft.com/winfx/2006/xaml/presentation';
export const NS_X = 'http://schemas.microsoft.com/winfx/2006/xaml';

export const lineStartOf = (text: string, off: number): number => text.lastIndexOf('\n', off - 1) + 1;
export const indentOf = (text: string, off: number): string => /^[ \t]*/.exec(text.slice(lineStartOf(text, off)))?.[0] ?? '';
export const onlyBlankBefore = (text: string, off: number): boolean => /^[ \t]*$/.test(text.slice(lineStartOf(text, off), off));
export const detectEol = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

/** Indent unit of a document: a tab when indented lines start with one, otherwise the smallest non-zero space indent (default 4). */
export function detectUnit(text: string): string {
  let min = 0;
  for (const m of text.matchAll(/^([ \t]+)\S/gm)) {
    if (m[1][0] === '\t') return '\t';
    if (!min || m[1].length < min) min = m[1].length;
    if (min <= 2) break;
  }
  return ' '.repeat(min || 4);
}

export const escAttr = (v: string): string => v.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The element the caret belongs to (start tag / end tag / attributes). Null in plain content gaps. */
export function elementAtCaret(ctx: RefCtx): XamlElement | null {
  const n = nodeAt(ctx.doc, ctx.start);
  if (!n.element || n.location === 'outside' || n.location === 'content') return null;
  return n.element;
}

export function attrAtCaret(ctx: RefCtx): XamlAttribute | undefined {
  const n = nodeAt(ctx.doc, ctx.start);
  if (n.attribute && (n.location === 'attributeName' || n.location === 'attributeValue' || n.location === 'attributeEquals')) return n.attribute;
  return undefined;
}

/** Contiguous sibling elements covered by the selection (or the single element at the caret). */
export function selectedSiblings(ctx: RefCtx): XamlElement[] {
  const { doc, start, end } = ctx;
  if (start === end) {
    const el = elementAtCaret(ctx);
    return el ? [el] : [];
  }
  let cover = elementAt(doc, start);
  while (cover && !(cover.startTag.end <= start && cover.endTag !== undefined && end <= cover.endTag.start)) cover = cover.parent;
  const list = cover ? cover.children : doc.roots;
  const hit = list.filter((c) => c.range.start < end && c.range.end > start);
  if (!hit.length) return [];
  const before = ctx.text.slice(Math.max(start, cover ? cover.startTag.end : 0), hit[0].range.start);
  const after = ctx.text.slice(hit[hit.length - 1].range.end, Math.min(end, cover?.endTag ? cover.endTag.start : ctx.text.length));
  // the selection must not cut through an element
  if (hit[0].range.start < start && !/^\s*$/.test(ctx.text.slice(hit[0].range.start, start)) && hit.length === 1) {
    const inner = hit[0];
    if (start > inner.range.start && end < inner.range.end) return [];
  }
  if (!/^\s*$/.test(before) && start > hit[0].range.start) return [];
  if (!/^\s*$/.test(after) && end < hit[hit.length - 1].range.end) return [];
  return hit;
}

/** Name of the prefix bound to a namespace URI in the scope of `el`. */
export function prefixFor(el: XamlElement, uri: string): string | undefined {
  for (const [p, u] of namespaceScope(el)) if (u === uri && p !== '') return p;
  return undefined;
}

export function removeAttr(text: string, a: XamlAttribute, path: string): Change {
  let s = a.fullRange.start;
  while (s > 0 && /[ \t\r\n]/.test(text[s - 1])) s--;
  return { path, start: s, end: a.fullRange.end, text: '' };
}

/** Inserts ` text` after the last attribute (or the element name). */
export function addAttr(el: XamlElement, text: string, path: string): Change {
  const last = el.attributes[el.attributes.length - 1];
  const at = last ? last.fullRange.end : el.name.range.end;
  return { path, start: at, end: at, text: ` ${text}` };
}

export function indentLines(text: string, prefix: string, eol: string): string {
  return text.split(/\r?\n/).map((l) => (l.trim() ? prefix + l : l)).join(eol);
}

export function dedentLines(text: string, unit: string, eol: string): string {
  return text.split(/\r?\n/).map((l) => (l.startsWith(unit) ? l.slice(unit.length) : l.replace(/^[ \t]{1,4}/, ''))).join(eol);
}

export const ATTACHED = /^(?:Grid|DockPanel|Canvas|Panel)\./;
export const isAttachedAttr = (a: XamlAttribute): boolean => ATTACHED.test(a.name.full);

/** Elements that are not real objects (cannot be wrapped, cannot own Resources). */
export const NON_OBJECTS = new Set(['Setter', 'Trigger', 'DataTrigger', 'MultiTrigger', 'MultiDataTrigger', 'EventTrigger', 'GradientStop', 'Condition', 'RowDefinition', 'ColumnDefinition', 'ResourceDictionary', 'Binding', 'MultiBinding', 'BeginStoryboard']);
