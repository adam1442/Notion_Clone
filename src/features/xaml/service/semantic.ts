import type { Catalog } from '../catalog/catalog';
import type { MarkupExtension } from '../parser/markup';
import { isMarkupValue, parseMarkup } from '../parser/markup';
import { resolveNamespace } from '../parser/queries';
import type { XamlAttribute, XamlDocument, XamlElement, XamlName } from '../parser/types';
import { resolveAttribute, resolveElement } from './resolve';
import type { SemToken, SemType } from './types';

interface Raw {
  start: number;
  end: number;
  type: SemType;
}

const MAX_TOKENS = 20000;

class Collector {
  readonly raw: Raw[] = [];
  add(start: number, end: number, type: SemType): void {
    if (end > start && this.raw.length < MAX_TOKENS) this.raw.push({ start, end, type });
  }
  prefix(name: XamlName): void {
    if (name.prefixRange) this.add(name.prefixRange.start, name.prefixRange.end, 'xamlPrefix');
  }
}

function markupTokens(cat: Catalog, el: XamlElement, ext: MarkupExtension, c: Collector, doc: XamlDocument): void {
  const full = ext.name;
  const ci = full.indexOf(':');
  const prefix = ci < 0 ? '' : full.slice(0, ci);
  const local = ci < 0 ? full : full.slice(ci + 1);
  if (ci >= 0) c.add(ext.nameRange.start, ext.nameRange.start + ci, 'xamlPrefix');
  c.add(ext.nameRange.start + (ci < 0 ? 0 : ci + 1), ext.nameRange.end, 'xamlMarkupExtension');
  const nsId = cat.nsIdForUri(resolveNamespace(el, prefix));
  const t = nsId ? cat.getType(nsId, local) ?? cat.getType(nsId, `${local}Extension`) : undefined;
  const firstPos = t?.positional?.[0];
  const valueKind = (param: string, text: string, start: number, end: number): void => {
    if (!text) return;
    if (param === 'ResourceKey') c.add(start, end, 'constant');
    else if (param === 'Path' || param === 'Property') {
      let at = start;
      for (const seg of text.split('.')) {
        const m = /[A-Za-z_]\w*/.exec(seg);
        if (m) c.add(at + m.index, at + m.index + m[0].length, 'property');
        at += seg.length + 1;
      }
    } else if (param === 'ElementName' || param === 'Name') c.add(start, end, 'variable');
    else if (param === 'TypeName' || param === 'AncestorType') c.add(start, end, 'class');
    else if (param === 'Member') c.add(start, end, 'constant');
    else {
      const def = t?.props?.[param];
      const members = def?.enum ? cat.enumMembers(def.enum) : undefined;
      if (members?.some((m) => m.toLowerCase() === text.toLowerCase())) c.add(start, end, 'enumMember');
    }
  };
  if (firstPos && ext.positional[0] && !ext.positional[0].nested) valueKind(firstPos, ext.positional[0].text, ext.positional[0].range.start, ext.positional[0].range.end);
  for (const p of ext.named) {
    c.add(p.nameRange.start, p.nameRange.end, 'property');
    if (p.value && !p.value.nested && !p.value.quoted) valueKind(p.name, p.value.text, p.value.range.start, p.value.range.end);
  }
  for (const n of ext.nested) markupTokens(cat, el, n, c, doc);
}

export function semanticTokens(cat: Catalog, doc: XamlDocument): SemToken[] {
  const c = new Collector();
  for (const el of doc.elements) {
    const info = resolveElement(cat, el);
    const names: XamlName[] = el.endTagName ? [el.name, el.endTagName] : [el.name];
    for (const n of names) {
      c.prefix(n);
      const ls = n.localRange.start;
      if (el.isPropertyElement) {
        c.add(ls, ls + el.ownerName.length, info.type ? 'class' : 'struct');
        if (info.prop) c.add(ls + el.ownerName.length + 1, n.localRange.end, info.attached ? 'xamlAttachedProperty' : 'property');
      } else c.add(ls, n.localRange.end, info.type ? 'class' : 'struct');
    }
    for (const a of el.attributes) attributeTokens(cat, el, info, a, c, doc);
  }
  c.raw.sort((a, b) => a.start - b.start || a.end - b.end);
  const out: SemToken[] = [];
  let lastEnd = -1;
  for (const r of c.raw) {
    if (r.start < lastEnd) continue;
    const p = doc.lineIndex.positionAt(r.start);
    const q = doc.lineIndex.positionAt(r.end);
    if (p.line !== q.line) continue;
    out.push({ line: p.line, start: p.col, length: r.end - r.start, type: r.type, modifiers: 0 });
    lastEnd = r.end;
  }
  return out;
}

function attributeTokens(cat: Catalog, el: XamlElement, info: ReturnType<typeof resolveElement>, a: XamlAttribute, c: Collector, doc: XamlDocument): void {
  if (a.isNamespaceDecl) return;
  c.prefix(a.name);
  const ai = resolveAttribute(cat, info, a);
  const ls = a.name.localRange.start;
  const le = a.name.localRange.end;
  switch (ai.kind) {
    case 'property': c.add(ls, le, 'property'); break;
    case 'attached': c.add(ls, le, 'xamlAttachedProperty'); break;
    case 'event': c.add(ls, le, 'event'); break;
    case 'directive': case 'xml': c.add(ls, le, 'keyword'); break;
    default: break;
  }
  if (!a.hasEquals || a.valueRange.end <= a.valueRange.start) return;
  if (isMarkupValue(a.raw)) {
    const root = parseMarkup(a.raw, a.valueRange.start);
    if (root) markupTokens(cat, el, root, c, doc);
    return;
  }
  const v = a.value.trim();
  if (!v || a.raw.includes('&')) return;
  const start = a.valueRange.start + (a.raw.length - a.raw.trimStart().length);
  const end = start + v.length;
  if (ai.kind === 'event') c.add(start, end, 'method');
  else if (ai.kind === 'directive' && a.name.local === 'Name') c.add(start, end, 'variable');
  else if (ai.kind === 'directive' && a.name.local === 'Key') c.add(start, end, 'constant');
  else if (ai.kind === 'property' && ai.prop?.name === 'Name') c.add(start, end, 'variable');
  else if ((ai.kind === 'property' || ai.kind === 'attached') && ai.prop?.def.enum) {
    const members = cat.enumMembers(ai.prop.def.enum);
    if (members?.some((m) => m.toLowerCase() === v.toLowerCase())) c.add(start, end, 'enumMember');
  }
}
