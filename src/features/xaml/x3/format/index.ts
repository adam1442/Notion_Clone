import { elementAt } from '../../parser/queries';
import { parseXaml } from '../../parser/parse';
import type { XamlDocument, XamlElement } from '../../parser/types';
import { modeOf } from './common';
import { XamlEmitter } from './emit';
import { DEFAULT_FORMAT_OPTIONS, type FormatOptions, type FormatResult, type RangeEdit, type RangeFormatResult } from './options';
import { sameTree } from './verify';

export * from './options';
export { sameTree, canonicalTree } from './verify';

function checkable(doc: XamlDocument): string | null {
  if (doc.roots.length !== 1) return 'the document must have exactly one root element';
  if (doc.diagnostics.some((d) => d.severity === 'error')) return doc.diagnostics.find((d) => d.severity === 'error')?.message ?? 'syntax error';
  for (const el of doc.elements) {
    if (el.unclosed || el.startTagUnterminated) return `<${el.name.full}> is not closed`;
    if (el.attributes.some((a) => !a.hasEquals || !a.terminated || a.quote === '')) return `malformed attribute on <${el.name.full}>`;
  }
  return null;
}

const detectEol = (text: string, o: FormatOptions): string => (o.eol !== 'auto' ? o.eol : text.includes('\r\n') ? '\r\n' : '\n');

/**
 * Formats a whole XAML document. Refuses (never guesses) when the text has syntax errors, and verifies the result by comparing a
 * normalized tree of both versions (names, attributes as sets, text with significant whitespace, comments).
 */
export function formatXaml(input: string, options: Partial<FormatOptions> = {}): FormatResult {
  const o = { ...DEFAULT_FORMAT_OPTIONS, ...options };
  const bom = input.charCodeAt(0) === 0xfeff ? '\ufeff' : '';
  const src = bom ? input.slice(1) : input;
  const doc = parseXaml(src, 0);
  const bad = checkable(doc);
  if (bad) return { ok: false, reason: `Not formatted: ${bad}.` };
  const out = bom + new XamlEmitter(src, doc, detectEol(src, o), o).document();
  if (!sameTree(src, bom ? out.slice(1) : out)) return { ok: false, reason: 'Formatting was aborted: the result was not equivalent to the original.' };
  return { ok: true, text: out, changed: out !== input };
}

/** Outermost inline-mode ancestor (or the element itself): inline content must not be re-indented piecemeal. */
function stable(el: XamlElement): XamlElement {
  let top = el;
  for (let p: XamlElement | null = el; p; p = p.parent) if (modeOf(p) === 'inline') top = p;
  return top;
}

/** Edits that reformat the elements covered by [start, end) (offsets into `input`, which must not start with a BOM). */
export function formatXamlRange(input: string, start: number, end: number, options: Partial<FormatOptions> = {}): RangeFormatResult {
  const o = { ...DEFAULT_FORMAT_OPTIONS, ...options };
  const doc = parseXaml(input, 0);
  const bad = checkable(doc);
  if (bad) return { ok: false, reason: `Not formatted: ${bad}.` };
  const em = new XamlEmitter(input, doc, detectEol(input, o), o);
  let cover = elementAt(doc, start === end ? start : start + 1);
  while (cover && !(end <= cover.range.end && start >= cover.range.start)) cover = cover.parent;
  let targets: XamlElement[] = [];
  if (cover && start >= cover.startTag.end && cover.endTag && end <= cover.endTag.start && start < end) {
    targets = cover.children.filter((c) => c.range.start < end && c.range.end > start);
  }
  if (!targets.length) targets = cover ? [cover] : doc.roots;
  const uniq = new Map<number, XamlElement>();
  for (const t of targets) {
    const s = stable(t);
    uniq.set(s.range.start, s);
  }
  const edits: RangeEdit[] = [];
  for (const el of uniq.values()) {
    const text = em.element(el, em.levelOf(el));
    if (text !== input.slice(el.range.start, el.range.end)) edits.push({ start: el.range.start, end: el.range.end, text });
  }
  let result = input;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) result = result.slice(0, e.start) + e.text + result.slice(e.end);
  if (!sameTree(input, result)) return { ok: false, reason: 'Formatting was aborted: the result was not equivalent to the original.' };
  return { ok: true, edits };
}
