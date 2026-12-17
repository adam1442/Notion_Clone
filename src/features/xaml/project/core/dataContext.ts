import { NS_BLEND } from '../../catalog/schema';
import { isMarkupValue, parseMarkup, type MarkupArg, type MarkupExtension, type MarkupParam } from '../../parser/markup';
import { findAttribute, resolveNamespace } from '../../parser/queries';
import type { Range, XamlAttribute, XamlElement } from '../../parser/types';
import type { TypeInfo } from '../csindex/types';
import type { ResEntry } from '../resources/resourceIndex';
import { parseTypeRef, xAttr } from '../xutil';
import { elementBType, parsePath, walkPath, type PathWalk } from './bindingPath';
import type { ProjEnv } from './project';
import { elementXType, namedElement, resolveXType, xTypeToB, type BType, type XType } from './xtypes';

export type DcKind = 'design' | 'datatype' | 'element' | 'item' | 'codebehind' | 'resource' | 'source' | 'none' | 'unknown';

export interface DcResult {
  bt?: BType;
  kind: DcKind;
  /** The source could not be determined: callers must not claim anything is missing. */
  unknown: boolean;
  /** Human-readable origin for hover and the dev route. */
  note: string;
}

const unknown = (kind: DcKind, note: string): DcResult => ({ kind, unknown: true, note });
const found = (bt: BType | undefined, kind: DcKind, note: string): DcResult => (bt ? { bt, kind, unknown: false, note } : unknown(kind, `${note} (type not resolvable)`));

export const extName = (ext: MarkupExtension): string => ext.name.replace(/^.*:/, '').replace(/Extension$/, '');

export function markupOf(a: XamlAttribute): MarkupExtension | null {
  return isMarkupValue(a.raw) ? parseMarkup(a.raw, a.valueRange.start) : null;
}

/** Text + range of a markup argument without the quotes. */
export function argText(env: ProjEnv, arg: MarkupArg): { text: string; range: Range } {
  let { start, end } = arg.range;
  const raw = env.doc.text.slice(start, end);
  if (arg.quoted && raw.length >= 2 && (raw[0] === "'" || raw[0] === '"')) {
    start++;
    if (raw[raw.length - 1] === raw[0]) end--;
  }
  return { text: env.doc.text.slice(start, end), range: { start, end } };
}

export const namedParam = (ext: MarkupExtension, ...names: string[]): MarkupParam | undefined => ext.named.find((p) => names.includes(p.name));

/** `{x:Type local:Foo}` | `local:Foo` | `Type=…` argument → type. */
export function typeOfArg(env: ProjEnv, el: XamlElement, arg: MarkupArg | null | undefined): XType | undefined {
  if (!arg) return undefined;
  if (arg.nested) {
    const inner = arg.nested.positional[0] ?? namedParam(arg.nested, 'Type')?.value;
    return inner ? typeOfArg(env, el, inner) : undefined;
  }
  const r = parseTypeRef(argText(env, arg).text);
  return r ? resolveXType(env, el, r.prefix, r.name) : undefined;
}

export interface BindingParts {
  ext: MarkupExtension;
  path?: { text: string; range: Range };
  elementName?: MarkupParam;
  relativeSource?: MarkupParam;
  source?: MarkupParam;
  converter?: MarkupParam;
}

export function bindingParts(env: ProjEnv, ext: MarkupExtension): BindingParts {
  const p = namedParam(ext, 'Path');
  const arg = p?.value ?? ext.positional[0];
  return {
    ext, path: arg && !arg.nested ? argText(env, arg) : undefined, elementName: namedParam(ext, 'ElementName'), relativeSource: namedParam(ext, 'RelativeSource'),
    source: namedParam(ext, 'Source'), converter: namedParam(ext, 'Converter'),
  };
}

export function entryXType(env: ProjEnv, e: ResEntry): XType | undefined {
  if (!e.typeUri) return undefined;
  const nsId = env.cat.nsIdForUri(e.typeUri);
  if (nsId) {
    const t = env.cat.getType(nsId, e.typeName);
    return t ? { kind: 'cat', type: t } : undefined;
  }
  for (const ns of env.p.q.namespacesForUri(e.typeUri) ?? []) {
    const info = env.p.q.findType(`${ns}.${e.typeName}`);
    if (info) return { kind: 'cs', info };
  }
  return undefined;
}

function designType(env: ProjEnv, n: XamlElement): DcResult | undefined {
  const a = n.attributes.find((x) => x.name.local === 'DataContext' && x.name.prefix && resolveNamespace(n, x.name.prefix) === NS_BLEND);
  if (!a) return undefined;
  const ext = markupOf(a);
  if (!ext) return unknown('design', 'd:DataContext');
  if (extName(ext) !== 'DesignInstance') return unknown('design', `d:DataContext (${extName(ext)} — type not inferable)`);
  const x = typeOfArg(env, n, namedParam(ext, 'Type')?.value ?? ext.positional[0]);
  return found(x ? xTypeToB(env, x) : undefined, 'design', 'd:DesignInstance');
}

function runtimeDc(env: ProjEnv, n: XamlElement, depth: number): DcResult | undefined {
  const pe = n.children.find((c) => c.isPropertyElement && c.propName === 'DataContext');
  if (pe) {
    const child = pe.children.find((c) => !c.isPropertyElement);
    if (!child) return unknown('element', '<X.DataContext> (empty)');
    const x = elementXType(env, child);
    return found(x ? xTypeToB(env, x) : undefined, 'element', `<${n.name.local}.DataContext>`);
  }
  const a = findAttribute(n, 'DataContext');
  if (!a) return undefined;
  const ext = markupOf(a);
  if (!ext) return unknown('element', 'DataContext (text)');
  const name = extName(ext);
  if (name === 'StaticResource' || name === 'DynamicResource') {
    const key = ext.positional[0] ? argText(env, ext.positional[0]).text : '';
    const v = env.p.res.visibleAt(env.path, env.doc, a.valueRange.start, 'dynamic', env.p.env());
    const entry = v.map.get(key)?.entry;
    const x = entry ? entryXType(env, entry) : undefined;
    return found(x ? xTypeToB(env, x) : undefined, 'resource', `DataContext={${name} ${key}}`);
  }
  if (name === 'Binding' && depth < 6) {
    const r = resolveBinding(env, n.parent ?? n, ext, depth + 1);
    return found(r.end, 'source', 'DataContext={Binding …}');
  }
  return unknown('element', `DataContext={${name} …}`);
}

function itemsOwner(owner: XamlElement | null): XamlElement | undefined {
  for (let a = owner; a; a = a.parent) {
    if (a.isPropertyElement) continue;
    if (findAttribute(a, 'ItemsSource') || a.children.some((c) => c.isPropertyElement && c.propName === 'ItemsSource')) return a;
  }
  return undefined;
}

function templateItemDc(env: ProjEnv, tpl: XamlElement, depth: number): DcResult {
  const pe = tpl.parent;
  if (!pe || !pe.isPropertyElement) return unknown('item', 'DataTemplate without DataType');
  const prop = pe.propName;
  const owner = pe.parent;
  if (!owner) return unknown('item', 'DataTemplate without owner');
  if (prop === 'ItemTemplate' || prop === 'CellTemplate' || prop === 'CellEditingTemplate') {
    const io = itemsOwner(owner);
    const a = io ? findAttribute(io, 'ItemsSource') : undefined;
    const ext = a ? markupOf(a) : null;
    if (!io || !ext || extName(ext) !== 'Binding') return unknown('item', `${prop} items not inferable`);
    const r = resolveBinding(env, io, ext, depth + 1);
    const item = r.end ? elementBType(env, r.end) : undefined;
    return found(item, 'item', `item type of ${io.name.local}.ItemsSource`);
  }
  if (prop === 'ContentTemplate') {
    const a = findAttribute(owner, 'Content');
    const ext = a ? markupOf(a) : null;
    if (!ext || extName(ext) !== 'Binding') return unknown('item', 'ContentTemplate content not inferable');
    return found(resolveBinding(env, owner, ext, depth + 1).end, 'item', `Content of ${owner.name.local}`);
  }
  return unknown('item', `${prop} (template context unknown)`);
}

function codeBehindDc(env: ProjEnv): DcResult {
  const cls = env.p.classOf(env.doc);
  if (!cls) return { kind: 'none', unknown: true, note: 'no x:Class type in the index' };
  const q = env.p.q;
  for (const part of cls.parts) {
    const ctx = { file: part.file, ns: part.ns, typeFull: cls.fullName };
    for (const h of part.dcHints) {
      if (h.kind === 'new' || h.kind === 'generic') {
        const info = q.resolveTypeName(h.text, ctx);
        if (info) return found({ kind: 'cs', ty: q.tyOf(info) }, 'codebehind', `${part.name} code-behind: DataContext = ${h.kind === 'new' ? 'new ' : ''}${h.text}`);
        continue;
      }
      let typeText = '';
      for (const m of cls.members) {
        if (m.kind === 'ctor') {
          const p = m.params.find((x) => x.name === h.text);
          if (p) typeText = p.type;
        }
        if (!typeText && (m.kind === 'field' || m.kind === 'property') && (m.name === h.text || m.name === `_${h.text}`)) typeText = m.type;
      }
      if (typeText) {
        const ty = q.resolveTypeText(typeText, ctx);
        if (ty.info || ty.builtin) return found({ kind: 'cs', ty }, 'codebehind', `${part.name} code-behind: DataContext = ${h.text}`);
      }
    }
  }
  return { kind: 'none', unknown: true, note: `no DataContext assignment found in ${cls.name}` };
}

/** DataContext type for bindings written on (or inside) `el`; strongest/nearest signal wins. */
export function dataContextAt(env: ProjEnv, el: XamlElement, depth = 0): DcResult {
  if (depth > 8) return unknown('unknown', 'recursion limit');
  for (let n: XamlElement | null = el; n; n = n.parent) {
    if (n.isPropertyElement) continue;
    const rt = runtimeDc(env, n, depth);
    if (rt) return rt;
    const ds = designType(env, n);
    if (ds) return ds;
    const local = n.name.local;
    if (local === 'DataTemplate' || local === 'HierarchicalDataTemplate') {
      const dt = findAttribute(n, 'DataType') ?? xAttr(n, 'DataType');
      if (dt) {
        const ext = markupOf(dt);
        const x = ext ? typeOfArg(env, n, ext.positional[0]) : (() => { const r = parseTypeRef(dt.value); return r ? resolveXType(env, n, r.prefix, r.name) : undefined; })();
        return found(x ? xTypeToB(env, x) : undefined, 'datatype', 'DataType');
      }
      return templateItemDc(env, n, depth);
    }
    if (local === 'ControlTemplate' || local === 'Style') return unknown('unknown', `${local}: bindings resolve against the templated control`);
  }
  return codeBehindDc(env);
}

function relativeSourceType(env: ProjEnv, el: XamlElement, p: MarkupParam): DcResult {
  const ext = p.value?.nested;
  if (!ext) return unknown('source', 'RelativeSource');
  const mode = ext.positional[0] ? argText(env, ext.positional[0]).text : namedParam(ext, 'Mode')?.value ? argText(env, namedParam(ext, 'Mode')?.value as MarkupArg).text : '';
  if (mode === 'Self') {
    const x = elementXType(env, el);
    return found(x ? xTypeToB(env, x) : undefined, 'source', 'RelativeSource Self');
  }
  const at = namedParam(ext, 'AncestorType');
  if (!at) return unknown('source', `RelativeSource ${mode}`);
  const x = typeOfArg(env, el, at.value);
  if (x?.kind === 'cat' && env.doc.root) {
    const rootType = elementXType(env, env.doc.root);
    const rootCat = rootType?.kind === 'cs' ? env.doc.root.name.local : '';
    if (rootCat === '' || x.type.name === env.doc.root.name.local) return found(rootType ? xTypeToB(env, rootType) : xTypeToB(env, x), 'source', `RelativeSource AncestorType=${x.type.name}`);
  }
  return found(x ? xTypeToB(env, x) : undefined, 'source', 'RelativeSource AncestorType');
}

/** Source object of a binding: ElementName / RelativeSource / Source override the DataContext. */
export function bindingSource(env: ProjEnv, el: XamlElement, parts: BindingParts, depth = 0): DcResult {
  if (parts.elementName?.value) {
    const name = argText(env, parts.elementName.value).text;
    const target = namedElement(env, name, el);
    const x = target ? elementXType(env, target) : undefined;
    return found(x ? xTypeToB(env, x) : undefined, 'source', `ElementName=${name}`);
  }
  if (parts.relativeSource) return relativeSourceType(env, el, parts.relativeSource);
  if (parts.source?.value) {
    const n = parts.source.value.nested;
    if (n && (extName(n) === 'StaticResource' || extName(n) === 'DynamicResource') && n.positional[0]) {
      const key = argText(env, n.positional[0]).text;
      const v = env.p.res.visibleAt(env.path, env.doc, parts.source.nameRange.start, 'dynamic', env.p.env());
      const entry = v.map.get(key)?.entry;
      const x = entry ? entryXType(env, entry) : undefined;
      return found(x ? xTypeToB(env, x) : undefined, 'source', `Source={StaticResource ${key}}`);
    }
    return unknown('source', 'Source=…');
  }
  return dataContextAt(env, el, depth + 1);
}

export interface BindingResolution {
  src: DcResult;
  walk?: PathWalk;
  segs: ReturnType<typeof parsePath>['segs'];
  end?: BType;
  parts: BindingParts;
}

/** Full resolution of a `{Binding …}`: source type, path walk, final type. */
export function resolveBinding(env: ProjEnv, el: XamlElement, ext: MarkupExtension, depth = 0): BindingResolution {
  const parts = bindingParts(env, ext);
  const src = bindingSource(env, el, parts, depth);
  const { segs, opaque } = parsePath(parts.path?.text ?? '', parts.path?.range.start ?? ext.range.start);
  if (opaque || !src.bt) return { src, segs, parts, end: undefined, walk: undefined };
  const walk = walkPath(env, src.bt, segs);
  return { src, walk, segs, parts, end: walk.failedAt < 0 && !walk.open ? walk.end : walk.end };
}

export const typeInfoOfX = (x: XType | undefined): TypeInfo | undefined => (x?.kind === 'cs' ? x.info : undefined);
