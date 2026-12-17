import type { Catalog } from '../catalog/catalog';
import { COLOR_NAMES, COMMON_FONTS, CURSOR_NAMES } from '../catalog/index';
import { COMMON_CLR_NAMESPACES, KNOWN_XMLNS } from '../catalog/schema';
import type { CatalogType, PropDef } from '../catalog/schema';
import { findAttribute, namespaceScope } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';
import type { CompletionContext } from './context';
import { resolveAttribute, resolveElement, setterTargetType } from './resolve';
import type { CompletionEntry, CompletionEnv } from './types';
import { hintValues } from './values';

type ValueCtx = Extract<CompletionContext, { kind: 'attributeValue' }>;
type MarkupCtx = Extract<CompletionContext, { kind: 'markup' }>;

const MARKUP_PRELUDE = [
  { text: '{StaticResource }', detail: 'resource reference', retrigger: true },
  { text: '{DynamicResource }', detail: 'dynamic resource reference', retrigger: true },
  { text: '{Binding }', detail: 'data binding', retrigger: true },
];

class Sink {
  readonly out: CompletionEntry[] = [];
  constructor(private readonly range: Range, private readonly quotes: boolean) {}

  add(label: string, kind: CompletionEntry['kind'], opts: Partial<CompletionEntry> & { group?: string } = {}): void {
    const { group = '1', insertText, ...rest } = opts;
    const raw = insertText ?? label;
    this.out.push({ label, kind, range: this.range, sortText: `${group}${label}`, ...rest, insertText: this.quotes ? `"${raw}"` : raw });
  }
}

function typeNames(cat: Catalog, filter?: (t: CatalogType) => boolean): CatalogType[] {
  const out: CatalogType[] = [];
  for (const t of cat.typesIn('presentation')) if (!t.isAbstract && t.kind !== 'ext' && t.kind !== 'enum' && (!filter || filter(t))) out.push(t);
  return out;
}

/** Offers the member list / hints that apply to a property definition. */
export function valuesForProp(cat: Catalog, def: PropDef, sink: Sink, env: CompletionEnv, owner?: { name: string; attrName: string }): void {
  if (def.enum) {
    for (const m of cat.enumMembers(def.enum) ?? []) sink.add(m, 'enumMember', { detail: def.enum, kind: 'enumMember' as const, group: '1' });
    return;
  }
  if (def.values) {
    for (const v of def.values) sink.add(v, 'value', { detail: def.type });
    return;
  }
  const base = def.type.replace(/\?$/, '');
  if (def.kind === 'bool') {
    sink.add('True', 'keyword', { group: '1' });
    sink.add('False', 'keyword', { group: '1' });
    if (def.type.endsWith('?')) sink.add('{x:Null}', 'keyword', { group: '2' });
    return;
  }
  if (def.kind === 'brush' || def.kind === 'color') {
    for (const c of COLOR_NAMES) sink.add(c, 'color', { detail: def.kind === 'brush' ? 'Brushes' : 'Colors', group: '1' });
    sink.add('#FF', 'snippet', { detail: '#AARRGGBB / #RRGGBB', insertText: '#', group: '0', retrigger: false });
    if (def.kind === 'brush') for (const m of MARKUP_PRELUDE.slice(0, 2)) sink.add(m.text, 'snippet', { detail: m.detail, group: '2', retrigger: true });
    return;
  }
  if (base === 'Cursor') {
    for (const c of CURSOR_NAMES) sink.add(c, 'enumMember', { detail: 'Cursors' });
    return;
  }
  if (def.kind === 'font') {
    for (const f of COMMON_FONTS) sink.add(f, 'value', { detail: 'font family' });
    return;
  }
  if (def.kind === 'uri') {
    const files = env.files?.(owner?.attrName === 'StartupUri' || owner?.attrName === 'Source' ? ['xaml', 'png', 'jpg', 'jpeg', 'gif', 'ico', 'bmp', 'svg', 'mp3', 'mp4', 'wav'] : ['xaml', 'png', 'jpg', 'ico']) ?? [];
    for (const f of files.slice(0, 200)) sink.add(f, 'file', { detail: 'workspace file', group: '1' });
    return;
  }
  if (base === 'Type') {
    for (const t of typeNames(cat)) sink.add(t.name, 'class', { detail: t.kind, group: t.kind === 'control' ? '1' : '2' });
    return;
  }
  for (const h of hintValues(def)) sink.add(h.label, 'value', { detail: h.detail, group: '1' });
  if (!def.kind) for (const m of MARKUP_PRELUDE) sink.add(m.text, 'snippet', { detail: m.detail, group: '8', retrigger: true });
}

function xmlnsValues(cat: Catalog, attr: XamlAttribute, sink: Sink): void {
  for (const k of KNOWN_XMLNS) sink.add(k.uri, 'module', { detail: k.prefix ? `xmlns:${k.prefix}` : 'default namespace', documentation: k.doc, group: '1' });
  for (const c of COMMON_CLR_NAMESPACES) sink.add(c.value, 'module', { detail: `xmlns:${c.prefix}`, group: '2', insertText: c.value, retrigger: false });
  for (const ns of cat.extraNamespaces()) sink.add(ns, 'module', { detail: 'extra catalog', group: '1' });
  for (const [, u] of cat.suggestedPrefixes()) sink.add(u, 'module', { detail: 'extra catalog', group: '1' });
  void attr;
}

export function completeAttributeValue(cat: Catalog, doc: XamlDocument, ctx: ValueCtx, env: CompletionEnv): CompletionEntry[] {
  const a = ctx.attribute;
  const el = ctx.element;
  const sink = new Sink(ctx.range, ctx.needsQuotes);
  const info = resolveElement(cat, el);
  const ai = resolveAttribute(cat, info, a);
  if (ai.kind === 'xmlns') {
    xmlnsValues(cat, a, sink);
    return sink.out;
  }
  if (ai.kind === 'directive' || ai.kind === 'xml') {
    const d = ai.directive;
    if (d?.values) for (const v of d.values) sink.add(v, 'value');
    else if (d?.kind === 'bool') valuesForProp(cat, d, sink, env);
    else if (a.name.local === 'Ignorable') sink.add('d', 'value', { detail: 'design-time namespace' });
    return sink.out;
  }
  // Setter / Trigger / Condition: Property="…" and Value="…" use the TargetType of the enclosing Style/Template
  if (info.type && ['Setter', 'Trigger', 'Condition'].includes(info.type.name) && !el.isPropertyElement) {
    const target = setterTargetType(cat, el);
    if (a.name.local === 'Property') {
      if (target) {
        for (const [n, ref] of cat.props(target)) if (!ref.def.type.endsWith('[]')) sink.add(n, 'property', { detail: `${ref.def.type} · ${ref.owner.name}`, documentation: ref.def.doc });
        for (const att of cat.allAttached()) sink.add(`${att.owner.name}.${att.name}`, 'property', { detail: `attached · ${att.def.type}`, group: '3' });
      }
      return sink.out;
    }
    if (a.name.local === 'Value' && target) {
      const pa = findAttribute(el, 'Property');
      const pn = pa?.value.trim();
      const def = pn ? cat.props(target).get(pn)?.def ?? (pn.includes('.') ? cat.attachedProp(pn.split('.')[0], pn.split('.')[1])?.def : undefined) : undefined;
      if (def) valuesForProp(cat, def, sink, env, { name: pn ?? '', attrName: 'Value' });
      return sink.out;
    }
  }
  if (ai.kind === 'property' || ai.kind === 'attached') {
    if (ai.prop) valuesForProp(cat, ai.prop.def, sink, env, { name: ai.prop.name, attrName: a.name.local });
    if (a.name.local === 'StartupUri' || a.name.local === 'Source') void 0;
  }
  void doc;
  return sink.out;
}

/** Own + inherited parameters of a markup extension (Binding inherits StringFormat, Delay, … from BindingBase). */
function extProps(cat: Catalog, ext: CatalogType): Record<string, PropDef> {
  const out: Record<string, PropDef> = {};
  for (const [k, v] of cat.props(ext)) out[k] = v.def;
  return out;
}

function extTypeFor(cat: Catalog, el: XamlElement, name: string): CatalogType | undefined {
  const colon = name.indexOf(':');
  const prefix = colon < 0 ? '' : name.slice(0, colon);
  let local = colon < 0 ? name : name.slice(colon + 1);
  const nsId = cat.nsIdForUri(namespaceScope(el).get(prefix));
  if (!nsId) return undefined;
  const t = cat.getType(nsId, local);
  if (t) return t;
  if (!local.endsWith('Extension')) local += 'Extension';
  return cat.getType(nsId, local);
}

export function completeMarkup(cat: Catalog, doc: XamlDocument, ctx: MarkupCtx, env: CompletionEnv): CompletionEntry[] {
  const { mctx, element: el, range } = ctx;
  const sink = new Sink(range, false);
  const scope = namespaceScope(el);
  const xPrefix = Array.from(scope).find(([, u]) => cat.nsIdForUri(u) === 'xaml')?.[0] ?? 'x';
  const dPrefix = Array.from(scope).find(([, u]) => cat.nsIdForUri(u) === 'blend')?.[0];
  const hasBrace = doc.text.charCodeAt(range.end) === 125;

  if (mctx.kind === 'name') {
    const names: { label: string; doc?: string; space: boolean }[] = [];
    for (const t of cat.typesIn('presentation')) if (t.isMarkupExtension && t.name !== 'MultiBinding') names.push({ label: t.name, doc: t.doc, space: true });
    for (const t of cat.typesIn('xaml')) if (t.isMarkupExtension && t.name !== 'Array') names.push({ label: `${xPrefix}:${t.name}`, doc: t.doc, space: t.name !== 'Null' });
    if (dPrefix) for (const t of cat.typesIn('blend')) if (t.isMarkupExtension) names.push({ label: `${dPrefix}:${t.name}`, doc: t.doc, space: true });
    for (const ns of cat.extraNamespaces()) {
      const pre = Array.from(scope).find(([, u]) => cat.nsIdForUri(u) === ns)?.[0];
      if (pre === undefined) continue;
      for (const t of cat.typesIn(ns)) if (t.isMarkupExtension) names.push({ label: pre ? `${pre}:${t.name}` : t.name, doc: t.doc, space: true });
    }
    for (const n of names) {
      sink.add(n.label, 'function', {
        detail: 'markup extension', documentation: n.doc, insertText: n.space ? `${n.label} ` : `${n.label}${hasBrace ? '' : '}'}`, retrigger: n.space, group: '1',
      });
    }
    return sink.out;
  }

  const ext = extTypeFor(cat, el, mctx.ext.name);
  if (!ext) return sink.out;
  const used = new Set(mctx.ext.named.map((p) => p.name));
  const positional = ext.positional ?? [];
  const props = extProps(cat, ext);

  if (mctx.kind === 'paramName' || mctx.kind === 'positional') {
    for (const [name, def] of Object.entries(props)) {
      if (used.has(name) && mctx.param?.name !== name) continue;
      sink.add(name, 'property', { detail: def.type, documentation: def.doc, insertText: `${name}=`, retrigger: true, group: positional.includes(name) ? '0' : '1', commitCharacters: ['='] });
    }
    // positional value hints (first argument only)
    if (mctx.positionalAllowed && mctx.ext.positional.length <= (mctx.kind === 'positional' ? 1 : 0) && mctx.ext.named.length === 0 && positional[0]) {
      const def = props[positional[0]];
      if (def) positionalValues(cat, ext, def, sink, mctx.prefix, doc, el);
    }
    return sink.out;
  }
  if (mctx.kind === 'paramValue' && mctx.param) {
    const def = props[mctx.param.name];
    if (def) paramValues(cat, ext, mctx.param.name, def, sink, mctx.prefix, doc, env);
    return sink.out;
  }
  return sink.out;
}

function positionalValues(cat: Catalog, ext: CatalogType, def: PropDef, sink: Sink, prefix: string, doc: XamlDocument, el: XamlElement): void {
  const name = positionalName(ext);
  if (ext.name === 'Static' || ext.name === 'Type') paramValues(cat, ext, name, def, sink, prefix, doc, {});
  else if (ext.name === 'RelativeSource') for (const m of cat.enumMembers('RelativeSourceMode') ?? []) sink.add(m, 'enumMember', { detail: 'RelativeSourceMode' });
  else if (ext.name === 'Reference') for (const n of namesInDoc(doc)) sink.add(n, 'variable', { detail: 'x:Name' });
  void el;
}

const positionalName = (ext: CatalogType): string => ext.positional?.[0] ?? '';

function namesInDoc(doc: XamlDocument): string[] {
  const out = new Set<string>();
  for (const e of doc.elements) for (const a of e.attributes) if ((a.name.full === 'x:Name' || a.name.full === 'Name') && a.value && !a.value.startsWith('{')) out.add(a.value);
  return Array.from(out);
}

function paramValues(cat: Catalog, ext: CatalogType, name: string, def: PropDef, sink: Sink, prefix: string, doc: XamlDocument, env: CompletionEnv): void {
  if (ext.name === 'Static' && name === 'Member') {
    const dot = prefix.indexOf('.');
    if (dot > 0) {
      const owner = prefix.slice(0, dot);
      for (const m of cat.statics(owner) ?? []) sink.add(`${owner}.${m}`, 'constant', { detail: 'static member', group: '1' });
    } else {
      for (const t of cat.staticTypeNames()) sink.add(t, 'class', { detail: 'static type', insertText: `${t}.`, retrigger: true, group: '1' });
    }
    return;
  }
  if (name === 'TypeName' || name === 'AncestorType' || def.type === 'Type') {
    for (const t of typeNames(cat)) sink.add(t.name, 'class', { detail: t.kind, group: t.kind === 'control' ? '1' : '2' });
    return;
  }
  if (name === 'ElementName' || (ext.name === 'Reference' && name === 'Name')) {
    for (const n of namesInDoc(doc)) sink.add(n, 'variable', { detail: 'x:Name', group: '1' });
    return;
  }
  if (name === 'RelativeSource') {
    sink.add('{RelativeSource Self}', 'snippet', { group: '1' });
    sink.add('{RelativeSource FindAncestor, AncestorType={x:Type }}', 'snippet', { group: '1' });
    sink.add('{RelativeSource TemplatedParent}', 'snippet', { group: '1' });
    return;
  }
  if (name === 'Converter' || name === 'Source' || name === 'ConverterParameter') {
    sink.add('{StaticResource }', 'snippet', { detail: 'resource reference', retrigger: true, group: '1' });
    return;
  }
  valuesForProp(cat, def, sink, env, { name, attrName: name });
}
