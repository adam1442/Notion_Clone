import { namespaceScope } from '../../parser/queries';
import type { XamlAttribute, XamlElement } from '../../parser/types';
import { ensureXmlns } from './resources';
import type { Change, Plan, RefactorAction, RefCtx } from './types';
import { NS_X } from './util';

export const WELL_KNOWN: Record<string, string> = {
  x: NS_X,
  d: 'http://schemas.microsoft.com/expression/blend/2008',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  sys: 'clr-namespace:System;assembly=mscorlib',
};

const PREFIX_IN_VALUE = /(?:^|[\s{,=(])([A-Za-z_][\w.-]*):[A-Za-z_]/g;

/** Prefixes used by element names, attribute names and markup in attribute values/text (declared or not). */
export function usedPrefixes(ctx: RefCtx, skip?: Set<XamlAttribute>): Map<string, XamlElement> {
  const used = new Map<string, XamlElement>();
  const note = (p: string, el: XamlElement): void => {
    if (p && p !== 'xmlns' && p !== 'xml' && !used.has(p)) used.set(p, el);
  };
  for (const el of ctx.doc.elements) {
    note(el.name.prefix, el);
    for (const a of el.attributes) {
      if (skip?.has(a)) continue;
      if (a.isNamespaceDecl) continue;
      note(a.name.prefix, el);
      for (const m of a.value.matchAll(PREFIX_IN_VALUE)) if (a.value.trimStart().startsWith('{') || /(?:Type|Target|Data)|Property|Source/.test(a.name.local) || a.name.prefix === 'mc') note(m[1], el);
    }
    for (const r of el.text) for (const m of ctx.text.slice(r.start, r.end).matchAll(PREFIX_IN_VALUE)) note(m[1], el);
  }
  return used;
}

function localNamespace(ctx: RefCtx): string | undefined {
  const cls = ctx.doc.root?.attributes.find((a) => a.name.full === 'x:Class')?.value;
  if (cls && cls.includes('.')) return cls.slice(0, cls.lastIndexOf('.'));
  return ctx.project?.info.rootNamespace || undefined;
}

function resolveUri(ctx: RefCtx, prefix: string, el: XamlElement): string | undefined {
  if (WELL_KNOWN[prefix]) return WELL_KNOWN[prefix];
  if (prefix === 'local') {
    const ns = localNamespace(ctx);
    return ns ? `clr-namespace:${ns}` : undefined;
  }
  // `prefix:Type` where Type is a project class
  const cs = ctx.project?.cs;
  if (!cs) return undefined;
  const types = new Set<string>();
  for (const e of ctx.doc.elements) if (e.name.prefix === prefix) types.add(e.name.local.split('.')[0]);
  for (const a of ctx.doc.elements.flatMap((e) => e.attributes)) for (const m of a.value.matchAll(new RegExp(`${prefix}:([A-Za-z_]\\w*)`, 'g'))) types.add(m[1]);
  void el;
  for (const t of types) {
    const hit = cs.typesByName(t)[0];
    if (hit?.ns) return `clr-namespace:${hit.ns}`;
  }
  return undefined;
}

function missing(ctx: RefCtx): { prefix: string; uri: string }[] {
  const root = ctx.doc.root;
  if (!root) return [];
  const out: { prefix: string; uri: string }[] = [];
  for (const [p, el] of usedPrefixes(ctx)) {
    if (namespaceScope(el).has(p)) continue;
    const uri = resolveUri(ctx, p, el);
    if (uri) out.push({ prefix: p, uri });
  }
  return out;
}

export const ADD_MISSING_XMLNS: RefactorAction = {
  id: 'xaml.addMissingXmlns',
  title: 'Add missing xmlns declarations',
  kind: 'quickfix',
  available: (ctx) => missing(ctx).length > 0,
  plan(ctx): Plan | null {
    const list = missing(ctx);
    if (!list.length || !ctx.doc.root) return null;
    const t = { path: ctx.path, text: ctx.text, doc: ctx.doc };
    const changes: Change[] = [];
    // all insertions land after the same attribute: chain them into one change
    let chain = '';
    let at = -1;
    for (const m of list) {
      const x = ensureXmlns(t, m.prefix, m.uri);
      for (const c of x.changes) {
        at = c.start;
        chain += c.text;
      }
    }
    if (at >= 0) changes.push({ path: ctx.path, start: at, end: at, text: chain });
    return { changes, message: `Added xmlns: ${list.map((m) => m.prefix).join(', ')}` };
  },
};

function unusedDecls(ctx: RefCtx): { attrs: XamlAttribute[]; ignorable?: { attr: XamlAttribute; keep: string[] } } | null {
  const root = ctx.doc.root;
  if (!root) return null;
  const ign = root.attributes.find((a) => a.name.full === 'mc:Ignorable');
  const used = usedPrefixes(ctx, ign ? new Set([ign]) : undefined);
  const declared = root.attributes.filter((a) => a.isNamespaceDecl && a.nsPrefix);
  const unused = new Set(declared.filter((a) => a.nsPrefix !== 'x' && a.nsPrefix !== 'mc' && !used.has(a.nsPrefix!)).map((a) => a.nsPrefix!));
  const ignList = ign ? ign.value.split(/\s+/).filter(Boolean) : [];
  const keep = ignList.filter((p) => !unused.has(p));
  const mcDecl = declared.find((a) => a.nsPrefix === 'mc');
  const mcUsed = used.has('mc') || keep.length > 0;
  const attrs = declared.filter((a) => unused.has(a.nsPrefix!));
  if (mcDecl && !mcUsed) attrs.push(mcDecl);
  if (!attrs.length) return null;
  return { attrs, ignorable: ign && keep.length !== ignList.length ? { attr: ign, keep } : undefined };
}

export const REMOVE_UNUSED_XMLNS: RefactorAction = {
  id: 'xaml.removeUnusedXmlns',
  title: 'Remove unused xmlns declarations',
  kind: 'quickfix',
  available: (ctx) => !!unusedDecls(ctx),
  plan(ctx): Plan | null {
    const u = unusedDecls(ctx);
    if (!u) return null;
    const changes: Change[] = [];
    const ign = u.ignorable?.attr;
    const dropIgnorable = !!ign && u.ignorable!.keep.length === 0;
    for (const a of u.attrs) changes.push(remove(ctx, a));
    if (ign && u.ignorable) {
      if (dropIgnorable) changes.push(remove(ctx, ign));
      else changes.push({ path: ctx.path, start: ign.valueRange.start, end: ign.valueRange.end, text: u.ignorable.keep.join(' ') });
    }
    return { changes, message: `Removed unused xmlns: ${u.attrs.map((a) => a.nsPrefix).join(', ')}` };
  },
};

function remove(ctx: RefCtx, a: XamlAttribute): Change {
  let s = a.fullRange.start;
  while (s > 0 && /[ \t\r\n]/.test(ctx.text[s - 1])) s--;
  return { path: ctx.path, start: s, end: a.fullRange.end, text: '' };
}

const xmlnsRank = (a: XamlAttribute): string => (a.nsPrefix === '' ? '0' : a.nsPrefix === 'x' ? '1' : `2${a.nsPrefix!.toLowerCase()}`);

function sortedDecls(ctx: RefCtx): { slots: XamlAttribute[]; sorted: XamlAttribute[] } | null {
  const root = ctx.doc.root;
  if (!root) return null;
  const slots = root.attributes.filter((a) => a.isNamespaceDecl && a.nsPrefix !== null && a.terminated);
  if (slots.length < 2) return null;
  const sorted = [...slots].sort((a, b) => (xmlnsRank(a) < xmlnsRank(b) ? -1 : xmlnsRank(a) > xmlnsRank(b) ? 1 : 0));
  return sorted.every((a, i) => a === slots[i]) ? null : { slots, sorted };
}

export const SORT_XMLNS: RefactorAction = {
  id: 'xaml.sortXmlns',
  title: 'Sort xmlns declarations',
  kind: 'refactor.rewrite',
  available: (ctx) => !!sortedDecls(ctx),
  plan(ctx): Plan | null {
    const s = sortedDecls(ctx);
    if (!s) return null;
    const changes = s.slots.map((slot, i): Change => ({ path: ctx.path, start: slot.fullRange.start, end: slot.fullRange.end, text: ctx.text.slice(s.sorted[i].fullRange.start, s.sorted[i].fullRange.end) }));
    return { changes, message: 'Sorted xmlns declarations' };
  },
};

/** Adds attributes to the root start tag in one change (used by d:DataContext). */
export function addRootAttributes(ctx: RefCtx, items: { name: string; value: string }[]): Change | null {
  const root = ctx.doc.root;
  if (!root || !items.length) return null;
  const last = root.attributes[root.attributes.length - 1];
  let sep = ' ';
  if (last && root.attributes.length > 1) sep = ctx.text.slice(root.attributes[root.attributes.length - 2].fullRange.end, last.fullRange.start);
  const at = last ? last.fullRange.end : root.name.range.end;
  return { path: ctx.path, start: at, end: at, text: items.map((i) => `${sep}${i.name}="${i.value}"`).join('') };
}
