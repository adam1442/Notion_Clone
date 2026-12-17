import { parseXaml } from '../../parser/parse';
import type { XamlElement } from '../../parser/types';
import { collectMarks, contentEnd, contentItems, modeOf, normalizeMarkup, type Mark } from './common';

const eolFix = (s: string): string => s.replace(/\r\n/g, '\n');

function walk(text: string, marks: Mark[], el: XamlElement): string {
  const attrs = el.attributes
    .map((a) => `${a.name.full}=${normalizeMarkup(eolFix(a.raw))}`)
    .sort()
    .join('\u0001');
  const inline = modeOf(el) === 'inline';
  let out = `<${el.name.full}\u0002${attrs}>`;
  for (const it of contentItems(text, marks, el.startTag.end, contentEnd(el), el.children)) {
    switch (it.kind) {
      case 'el': out += walk(text, marks, it.el); break;
      case 'ws': if (inline) out += `\u0003${eolFix(it.text)}\u0003`; break;
      default: out += `${it.kind}:${eolFix(it.text.trim())}\u0004`; break;
    }
  }
  return out + `</${el.name.full}>`;
}

/**
 * Canonical string of a document: element names, attributes as an unordered set (markup-extension spacing normalized), comments, CDATA,
 * text, and whitespace wherever it is significant. Null when the text does not parse into a single root.
 */
export function canonicalTree(text: string): string | null {
  const doc = parseXaml(text, 0);
  if (doc.roots.length !== 1) return null;
  const marks = collectMarks(doc);
  const root = doc.roots[0];
  let out = '';
  for (const it of contentItems(text, marks, 0, root.range.start, [])) if (it.kind !== 'ws' && it.kind !== 'el') out += `${it.kind}:${eolFix(it.text.trim())}\u0004`;
  out += walk(text, marks, root);
  for (const it of contentItems(text, marks, root.range.end, text.length, [])) if (it.kind !== 'ws' && it.kind !== 'el') out += `${it.kind}:${eolFix(it.text.trim())}\u0004`;
  return out;
}

export function sameTree(a: string, b: string): boolean {
  const x = canonicalTree(a);
  const y = canonicalTree(b);
  return x !== null && x === y;
}
