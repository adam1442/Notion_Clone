import type { XamlDocument, XamlElement } from '../../parser/types';
import { collectMarks, contentEnd, contentItems, modeOf, normalizeMarkup, sortAttributes, type Item, type Mark } from './common';
import type { FormatOptions } from './options';

const visualLen = (s: string, tab: number): number => {
  let n = 0;
  for (const c of s) n += c === '\t' ? tab : 1;
  return n;
};

/** Pure serializer: every piece of text that is not markup structure is copied from the source untouched. */
export class XamlEmitter {
  private readonly marks: Mark[];
  readonly unit: string;

  constructor(readonly text: string, readonly doc: XamlDocument, readonly eol: string, readonly o: FormatOptions) {
    this.marks = collectMarks(doc);
    this.unit = o.useTabs ? '\t' : ' '.repeat(Math.max(1, o.indentSize));
  }

  levelOf(el: XamlElement): number {
    let n = 0;
    for (let p = el.parent; p; p = p.parent) n++;
    return n;
  }

  /** The whole document. */
  document(): string {
    const root = this.doc.roots[0];
    const before = contentItems(this.text, this.marks, 0, root.range.start, []);
    const after = contentItems(this.text, this.marks, root.range.end, this.text.length, []);
    const lines = this.items([...before, { kind: 'el', el: root }, ...after], 0, true);
    return lines.join(this.eol) + (/\n\s*$/.test(this.text) ? this.eol : '');
  }

  private attrText(a: XamlElement['attributes'][number]): string {
    const q = a.quote === "'" ? "'" : '"';
    const value = this.o.normalizeMarkupExtensions && q === '"' ? normalizeMarkup(a.raw) : a.raw;
    return `${a.name.full}=${q}${value}${q}`;
  }

  /** `<Name attrs>` (first line has no indentation; continuation lines carry `ind`). */
  startTag(el: XamlElement, ind: string, selfClose: boolean, compact: boolean): string {
    const o = this.o;
    const name = el.name.full;
    const attrs = sortAttributes(el.attributes, o.attributeOrder).map((a) => this.attrText(a));
    const close = selfClose ? (o.spaceBeforeSelfClose ? ' />' : '/>') : '>';
    if (!attrs.length) return `<${name}${close}`;
    const single = `<${name} ${attrs.join(' ')}${close}`;
    if (compact) return single;
    const multiValue = attrs.some((a) => a.includes('\n'));
    if (!multiValue && attrs.length <= o.attributesPerLineThreshold && visualLen(ind, o.indentSize) + single.length <= o.maxLineLength) return single;
    const lines: string[] = [];
    if (o.keepFirstAttributeOnSameLine) {
      const pad = ind + ' '.repeat(name.length + 2);
      lines.push(`<${name} ${attrs[0]}`, ...attrs.slice(1).map((a) => pad + a));
    } else {
      lines.push(`<${name}`, ...attrs.map((a) => ind + this.unit + a));
    }
    lines[lines.length - 1] += close;
    return lines.join(this.eol);
  }

  /** Element text (first line unindented, continuation lines absolutely indented for `level`). */
  element(el: XamlElement, level: number): string {
    const ind = this.unit.repeat(level);
    if (modeOf(el) === 'inline') return this.startTag(el, ind, false, false) + this.inlineInner(el) + `</${el.name.full}>`;
    const items = contentItems(this.text, this.marks, el.startTag.end, contentEnd(el), el.children);
    if (!items.some((i) => i.kind !== 'ws')) {
      if (el.selfClosing || this.o.selfCloseEmptyElements) return this.startTag(el, ind, true, false);
      return this.startTag(el, ind, false, false) + `</${el.name.full}>`;
    }
    const lines = [this.startTag(el, ind, false, false), ...this.items(items, level + 1, false), `${ind}</${el.name.full}>`];
    return lines.join(this.eol);
  }

  private inlineInner(el: XamlElement): string {
    let out = '';
    let pos = el.startTag.end;
    for (const c of el.children) {
      out += this.text.slice(pos, c.range.start) + this.inlineElement(c);
      pos = c.range.end;
    }
    return out + this.text.slice(pos, contentEnd(el));
  }

  private inlineElement(el: XamlElement): string {
    if (el.selfClosing) return this.startTag(el, '', true, true);
    return this.startTag(el, '', false, true) + this.inlineInner(el) + `</${el.name.full}>`;
  }

  /** Lines for a run of content items at `level`. */
  private items(items: Item[], level: number, top: boolean): string[] {
    const ind = this.unit.repeat(level);
    const out: string[] = [];
    let blanks = 0;
    let gapNl = -1;
    for (const it of items) {
      if (it.kind === 'ws') {
        gapNl = it.nl;
        blanks = Math.max(0, it.nl - 1);
        continue;
      }
      const text = it.kind === 'el' ? this.element(it.el, level) : it.kind === 'raw' ? it.text.trim() : it.text;
      if (it.kind === 'comment' && out.length && gapNl <= 0 && !top) {
        out[out.length - 1] += ` ${text}`;
      } else {
        if (out.length) for (let k = 0; k < Math.min(blanks, this.o.maxBlankLines); k++) out.push('');
        out.push(ind + text);
      }
      blanks = 0;
      gapNl = 0;
    }
    return out;
  }
}
