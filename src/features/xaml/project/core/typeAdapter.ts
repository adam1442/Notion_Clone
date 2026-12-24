/**
 * One adapter from a C# index type to a catalog type (own members only; inheritance is expressed by `base`, so the catalog's
 * normal chain walking applies). Never touches the shared catalog — see `projectCatalog.ts`.
 */
import type { Catalog } from '../../catalog/catalog';
import type { CatalogType, EventDef, PropDef, TypeKind } from '../../catalog/schema';
import type { TyCtx, TypeQuery } from '../csindex/typeQuery';
import type { CsAttribute, CsMember, CsType, TypeInfo } from '../csindex/types';

export interface AdaptEnv {
  q: TypeQuery;
  /** The shared catalog (framework + extra/reflected types). Read only. */
  base: Catalog;
  /** Catalog key of a project enum (never a name that would shadow a catalog enum with other members). */
  enumKey(info: TypeInfo): string;
  /** Base of a partial class that declares none: taken from its XAML root element. */
  rootBase?(info: TypeInfo): BaseRef | undefined;
}

/**
 * `base` of an adapted type is an unambiguous reference, so a project `Button : System.Windows.Controls.Button` cannot loop:
 * `cs:<full name>` (project type), `wpf:<name>`, `cat:<ns>|<name>` (extra / reflected) or `?<name>` (unresolved).
 */
export type BaseRef = string;

const FRAMEWORK_NS = new Set(['presentation', 'system', 'xaml']);
const lastSeg = (s: string): string => s.slice(s.lastIndexOf('.') + 1);
const bare = (s: string): string => s.replace(/^global::/, '').replace(/<.*$/, '').replace(/\?$/, '').trim();
export const isElementKind = (t: TypeInfo): boolean => t.kind === 'class' || t.kind === 'record' || t.kind === 'struct' || t.kind === 'recordStruct';

export function baseRefOf(env: AdaptEnv, info: TypeInfo): BaseRef | undefined {
  for (const part of info.parts) {
    const ctx: TyCtx = { file: part.file, ns: part.ns, typeFull: part.fullName };
    for (const raw of part.bases) {
      const text = bare(raw);
      const simple = lastSeg(text);
      const wpf = env.base.getType('presentation', simple);
      if (wpf && text.startsWith('System.Windows.')) return `wpf:${simple}`;
      const hit = env.q.resolveTypeName(text, ctx);
      if (hit && hit.fullName !== info.fullName) {
        if (hit.kind === 'interface') continue;
        return `cs:${hit.fullName}`;
      }
      // a qualified name from another library that merely ends like a WPF type (`Vendor.Window`) is not that type
      const foreign = text.includes('.');
      if (wpf && !foreign) return `wpf:${simple}`;
      const extra = env.base.findType(simple);
      if (extra && !(foreign && FRAMEWORK_NS.has(extra.ns))) return `cat:${extra.ns}|${extra.name}`;
      if (/^I[A-Z]/.test(simple) || simple === 'object' || simple === 'Object') continue;
      return `?${simple}`;
    }
  }
  if (info.kind !== 'class' || !info.isPartial) return undefined;
  const fromXaml = env.rootBase?.(info);
  // a code-behind whose XAML is not known has an unknown base: never claim that a member does not exist
  return fromXaml ?? (info.parts.some((p) => /\.xaml\.cs$/i.test(p.file)) ? `?${info.name}` : undefined);
}

/** Element kind of the nearest framework ancestor. */
function kindOf(env: AdaptEnv, ref: BaseRef | undefined): TypeKind {
  for (let i = 0; ref && i < 16; i++) {
    if (ref.startsWith('wpf:')) return env.base.getType('presentation', ref.slice(4))?.kind ?? 'control';
    if (!ref.startsWith('cs:')) break;
    const next = env.q.findType(ref.slice(3));
    ref = next ? baseRefOf(env, next) : undefined;
  }
  return 'other';
}

const KINDS: Record<string, PropDef['kind']> = {
  bool: 'bool', double: 'double', float: 'double', decimal: 'double', int: 'int', uint: 'int', long: 'int', ulong: 'int', short: 'int', ushort: 'int', byte: 'int', sbyte: 'int', string: 'string',
  Brush: 'brush', SolidColorBrush: 'brush', LinearGradientBrush: 'brush', Color: 'color', Thickness: 'thickness', GridLength: 'gridlength', CornerRadius: 'cornerRadius', Point: 'point', Size: 'size',
  Rect: 'rect', Duration: 'duration', TimeSpan: 'duration', KeyTime: 'duration', Geometry: 'geometry', StreamGeometry: 'geometry', PathGeometry: 'geometry', FontFamily: 'font', Uri: 'uri', ImageSource: 'uri',
};
const ALIASES: Record<string, string> = {
  Boolean: 'bool', Double: 'double', Single: 'float', Decimal: 'decimal', Int32: 'int', UInt32: 'uint', Int64: 'long', UInt64: 'ulong', Int16: 'short', UInt16: 'ushort', Byte: 'byte', SByte: 'sbyte', String: 'string', Object: 'object',
};
const FRAMEWORK_COLLECTIONS: Record<string, string> = { UIElementCollection: 'UIElement', ItemCollection: 'object', InlineCollection: 'Inline', ResourceDictionary: '' };

/** Property type text → catalog `PropDef` (type, value kind, enum). */
function typeDef(env: AdaptEnv, text: string, ctx: TyCtx): PropDef {
  let s = text.replace(/global::/g, '').trim();
  let nullable = s.endsWith('?');
  s = s.replace(/\?$/, '');
  const wrapped = /^(?:System\.)?Nullable<(.+)>$/.exec(s);
  if (wrapped) {
    s = wrapped[1].trim();
    nullable = true;
  }
  const ty = env.q.resolveTypeText(s, ctx);
  if (ty.info?.kind === 'enum') return { type: `${ty.info.name}${nullable ? '?' : ''}`, enum: env.enumKey(ty.info) };
  const simple = lastSeg(bare(s));
  const name = ALIASES[simple] ?? simple;
  const item = s.endsWith(']') ? ty.args[0] : FRAMEWORK_COLLECTIONS[name] || (/^FreezableCollection</.test(s) ? s.slice(s.indexOf('<') + 1, -1) : undefined);
  if (item) return { type: `${lastSeg(bare(item))}[]` };
  const element = env.q.elementTypeOf(ty);
  if (element) return { type: `${element.name}[]` };
  const def: PropDef = { type: nullable ? `${name}?` : name };
  if (ty.info) {
    // a project class: only brush/geometry subclasses keep a textual form, which we do not know — no value kind
    return def;
  }
  if (env.base.enumMembers(name)) def.enum = name;
  const kind = KINDS[name];
  if (kind) def.kind = kind;
  return def;
}

const attr = (attrs: CsAttribute[], name: string): CsAttribute | undefined => attrs.find((a) => a.name === name);
function flags(attrs: CsAttribute[]): Pick<PropDef, 'obsolete' | 'hidden'> {
  const out: Pick<PropDef, 'obsolete' | 'hidden'> = {};
  if (attr(attrs, 'Obsolete')) out.obsolete = true;
  if (attr(attrs, 'EditorBrowsable')?.args.includes('Never')) out.hidden = true;
  return out;
}

const visible = (m: CsMember): boolean => m.access === 'public' || m.access === 'internal';
const ctxOfPart = (t: CsType): TyCtx => ({ file: t.file, ns: t.ns, typeFull: t.fullName });

function eventArgs(type: string): string {
  const s = type.replace(/global::/g, '').replace(/\?$/, '').trim();
  const lt = s.indexOf('<');
  const head = lastSeg(lt < 0 ? s : s.slice(0, lt));
  const arg = lt < 0 ? '' : s.slice(lt + 1, s.lastIndexOf('>'));
  if (head === 'EventHandler') return arg ? lastSeg(arg) : 'EventArgs';
  if (head === 'RoutedPropertyChangedEventHandler') return `RoutedPropertyChangedEventArgs<${arg}>`;
  return head.endsWith('EventHandler') ? `${head.slice(0, -'Handler'.length)}Args` : head;
}

function attachedDef(env: AdaptEnv, info: TypeInfo, m: CsMember): PropDef | undefined {
  const field = info.members.find((x) => x.kind === 'field' && x.nameStart === m.nameStart && x.owner.file === m.owner.file);
  if (field && !visible(field) && m.canWrite) return undefined;
  const getter = info.members.find((x) => x.kind === 'method' && x.name === `Get${m.name}`);
  const setter = info.members.find((x) => x.kind === 'method' && x.name === `Set${m.name}`);
  const def: PropDef = { ...typeDef(env, m.type, ctxOfPart(m.owner)), attached: true, isDP: true, ...flags([...(getter?.attrs ?? []), ...(setter?.attrs ?? [])]) };
  const doc = m.doc || getter?.doc;
  if (doc) def.doc = doc;
  if (!m.canWrite) def.readOnlyDP = true;
  const target = lastSeg(bare(getter?.params[0]?.type ?? ''));
  if (env.base.getType('presentation', target)) def.target = target;
  const forType = /typeof\s*\(\s*(?:[\w.]+\.)?(\w+)/.exec(attr(getter?.attrs ?? [], 'AttachedPropertyBrowsableForType')?.args ?? '')?.[1];
  if (forType) def.attachedFor = { types: [forType] };
  return def;
}

const GENERATOR_ATTR = /^(DependencyProperty|AttachedDependencyProperty|AttachedProperty|RoutedEvent)(<|$)/;

export interface Adapted {
  type: CatalogType;
  /** Members may be missing (unresolved source generator): never report unknown members. */
  open: boolean;
}

export function adaptType(env: AdaptEnv, info: TypeInfo): Adapted {
  const props: Record<string, PropDef> = {};
  const events: Record<string, EventDef> = {};
  const clr = new Map<string, CsMember>();
  const dps = new Map<string, CsMember>();
  const evs = new Map<string, CsMember>();
  let open = info.attrs.some((a) => GENERATOR_ATTR.test(a.name));
  for (const m of info.members) {
    if (m.extensionOf) continue;
    if (m.attrs.some((a) => GENERATOR_ATTR.test(a.name))) open = true;
    if (m.kind === 'property') {
      if (m.source === 'dependency') dps.set(m.name, m);
      else if (!m.isStatic && visible(m)) clr.set(m.name, m);
    } else if (m.kind === 'event' && !m.isStatic && visible(m) && !/^RoutedEvent$/.test(lastSeg(m.type))) {
      if (m.source !== 'dependency' || !evs.has(m.name)) evs.set(m.name, m);
    }
  }
  for (const [name, m] of dps) {
    if (m.attached) {
      const def = attachedDef(env, info, m);
      if (def) props[name] = def;
      continue;
    }
    if (clr.has(name)) continue;
    // registered without a CLR wrapper: settable in XAML only when the registration field is visible
    const field = info.members.find((x) => x.kind === 'field' && x.nameStart === m.nameStart && x.owner.file === m.owner.file);
    // a private `DependencyPropertyKey` is the normal read-only pattern; a private writable registration is an implementation detail
    if (field && !visible(field) && m.canWrite) continue;
    props[name] = { ...typeDef(env, m.type, ctxOfPart(m.owner)), isDP: true, ...(m.canWrite ? {} : { readOnlyDP: true }), ...(m.doc ? { doc: m.doc } : {}) };
  }
  for (const [name, m] of clr) {
    const dp = dps.get(name);
    const def: PropDef = { ...typeDef(env, m.type, ctxOfPart(m.owner)), ...flags(m.attrs) };
    const doc = m.doc || dp?.doc;
    if (doc) def.doc = doc;
    if (dp && !dp.attached) {
      def.isDP = true;
      if (!dp.canWrite) def.readOnlyDP = true;
    } else if (!m.canWrite && !def.type.endsWith('[]')) def.hidden = true; // known (never "unknown"), but not settable
    props[name] = def;
  }
  for (const [name, m] of evs) {
    const obsolete = attr(m.attrs, 'Obsolete') ? ' (obsolete)' : '';
    events[name] = { args: eventArgs(m.type), ...(m.doc || obsolete ? { doc: `${m.doc}${obsolete}`.trim() } : {}) };
  }
  const base = baseRefOf(env, info);
  const type: CatalogType = { name: info.name, ns: `cs:${info.ns}`, kind: kindOf(env, base), props, events };
  if (base) type.base = base;
  if (info.doc) type.doc = info.doc;
  if (info.isAbstract || info.isStatic) type.isAbstract = true;
  if (attr(info.attrs, 'Obsolete')) type.obsolete = true;
  const content = /(?:"([^"]+)"|nameof\s*\(\s*(?:[\w.]+\.)?(\w+)\s*\))/.exec(attr(info.attrs, 'ContentProperty')?.args ?? '');
  if (content) type.contentProperty = content[1] ?? content[2];
  return { type, open };
}
