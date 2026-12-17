import { markupHitAt, parseMarkup } from '../../parser/markup';
import { findAttribute, nodeAt } from '../../parser/queries';
import type { Range, XamlAttribute, XamlElement } from '../../parser/types';
import type { MemberEntry } from '../core/bindingPath';
import { argText, extName, resolveBinding, typeOfArg } from '../core/dataContext';
import type { ProjEnv } from '../core/project';
import { elementXType, resolveXType } from '../core/xtypes';
import type { TypeInfo } from '../csindex/types';
import { nameAttr, nameOf, parseTypeRef, xAttr } from '../xutil';
import { eventOfAttribute } from './completeEvents';

export interface Loc {
  path: string;
  start: number;
  end: number;
}

export type Sym =
  | { kind: 'type'; info: TypeInfo; range: Range }
  | { kind: 'class'; info: TypeInfo | undefined; name: string; range: Range }
  | { kind: 'member'; entry: MemberEntry; owner: string; range: Range }
  | { kind: 'resource'; key: string; id: string; range: Range; decl: boolean; at: number }
  | { kind: 'name'; name: string; range: Range; decl: boolean }
  | { kind: 'handler'; name: string; range: Range; cls: TypeInfo | undefined; args: string }
  | { kind: 'file'; path: string | undefined; source: string; range: Range };

const NAME_REF_ATTRS = new Set(['TargetName', 'SourceName', 'Storyboard.TargetName', 'ElementName']);
const TYPE_ATTRS = new Set(['DataType', 'TargetType', 'x:DataType', 'AncestorType']);

function plainSymbol(env: ProjEnv, el: XamlElement, a: XamlAttribute): Sym | undefined {
  const range = a.valueRange;
  const v = a.value;
  if (!v) return undefined;
  if (a === xAttr(el, 'Class')) return { kind: 'class', info: env.p.cs.getType(v), name: v, range };
  if (a === nameAttr(el)) return { kind: 'name', name: v, range, decl: true };
  if (a === xAttr(el, 'Key')) return { kind: 'resource', key: v, id: v, range, decl: true, at: a.valueRange.start };
  if (NAME_REF_ATTRS.has(a.name.full)) return { kind: 'name', name: v, range, decl: false };
  const ev = eventOfAttribute(env, el, a.name.full);
  if (ev) return { kind: 'handler', name: v, range, cls: env.p.classOf(env.doc), args: ev.args };
  if (TYPE_ATTRS.has(a.name.full)) {
    const r = parseTypeRef(v);
    const x = r ? resolveXType(env, el, r.prefix, r.name) : undefined;
    if (x?.kind === 'cs') return { kind: 'type', info: x.info, range };
  }
  if (a.name.full === 'Source' && el.name.local === 'ResourceDictionary') {
    const r = env.p.res.resolveSource(v, env.path, env.p.env());
    return { kind: 'file', path: r.path, source: v, range };
  }
  return undefined;
}

function markupSymbol(env: ProjEnv, el: XamlElement, a: XamlAttribute, offset: number): Sym | undefined {
  const root = parseMarkup(a.raw, a.valueRange.start);
  const hit = root ? markupHitAt(root, offset) : null;
  if (!hit) return undefined;
  const name = extName(hit.ext);
  const arg = hit.arg;
  const isValue = hit.part === 'positional' || hit.part === 'paramValue';
  if ((name === 'StaticResource' || name === 'DynamicResource') && isValue && arg && !arg.nested) {
    const t = argText(env, arg);
    return { kind: 'resource', key: t.text, id: t.text, range: t.range, decl: false, at: hit.ext.range.start };
  }
  if ((name === 'Type' || name === 'DesignInstance') && isValue && arg && (name === 'Type' || hit.part === 'positional' || hit.param?.name === 'Type')) {
    const t = argText(env, arg);
    const r = parseTypeRef(t.text);
    const x = r ? resolveXType(env, el, r.prefix, r.name) : undefined;
    return x?.kind === 'cs' ? { kind: 'type', info: x.info, range: t.range } : undefined;
  }
  if (name === 'Reference' && isValue && arg) {
    const t = argText(env, arg);
    return { kind: 'name', name: t.text, range: t.range, decl: false };
  }
  if (name === 'RelativeSource' && hit.part === 'paramValue' && hit.param?.name === 'AncestorType') {
    const x = typeOfArg(env, el, arg);
    return x?.kind === 'cs' && arg ? { kind: 'type', info: x.info, range: argText(env, arg).range } : undefined;
  }
  if (name === 'Static' && isValue && arg && !arg.nested) {
    const t = argText(env, arg);
    const m = /^(?:([^\s:]+):)?([^\s:.]+)\.([^\s:.]+)$/.exec(t.text);
    const x = m ? resolveXType(env, el, m[1] ?? '', m[2]) : undefined;
    if (m && x?.kind === 'cs') {
      const mi = env.p.q.findMember(x.info, m[3]);
      if (mi) return { kind: 'member', entry: { name: mi.member.name, type: mi.member.type, kind: mi.member.kind === 'method' ? 'method' : 'property', generated: false, isCommand: false, access: mi.member.access, declaring: mi.declaringName, doc: mi.member.doc, member: mi.member }, owner: x.info.name, range: t.range };
    }
    return x?.kind === 'cs' ? { kind: 'type', info: x.info, range: { start: t.range.start, end: t.range.start + (m?.[1] ? m[1].length + 1 : 0) + (m?.[2].length ?? 0) } } : undefined;
  }
  if (name === 'Binding') {
    if (hit.part === 'paramValue' && hit.param?.name === 'ElementName' && arg) {
      const t = argText(env, arg);
      return { kind: 'name', name: t.text, range: t.range, decl: false };
    }
    const isPath = (hit.part === 'positional' && hit.ext.positional[0] === arg) || (hit.part === 'paramValue' && hit.param?.name === 'Path');
    if (isPath) {
      const res = resolveBinding(env, el, hit.ext);
      const step = res.walk?.steps.find((s) => offset >= s.seg.start && offset <= s.seg.end);
      if (step?.entry) {
        const owner = step.entry.declaring;
        return { kind: 'member', entry: step.entry, owner, range: { start: step.seg.start, end: step.seg.end } };
      }
    }
  }
  return undefined;
}

/** What the caret points at, in project terms (types, members, resources, names, handlers, files). */
export function symbolAt(env: ProjEnv, offset: number): Sym | undefined {
  const n = nodeAt(env.doc, offset);
  const el = n.element;
  if (!el) return undefined;
  if (n.location === 'startTagName' || n.location === 'endTagName') {
    const x = elementXType(env, el);
    if (x?.kind !== 'cs') return undefined;
    const nm = n.location === 'endTagName' && el.endTagName ? el.endTagName : el.name;
    const end = el.isPropertyElement ? nm.localRange.start + el.ownerName.length : nm.localRange.end;
    if (el.isPropertyElement && offset > end) return undefined;
    return { kind: 'type', info: x.info, range: { start: nm.localRange.start, end } };
  }
  if (n.location === 'attributeValue' && n.attribute) {
    const a = n.attribute;
    if (offset < a.valueRange.start || offset > a.valueRange.end) return undefined;
    return a.raw.startsWith('{') ? markupSymbol(env, el, a, offset) : plainSymbol(env, el, a);
  }
  return undefined;
}

export function definitions(env: ProjEnv, sym: Sym): Loc[] {
  const q = env.p.q;
  switch (sym.kind) {
    case 'type': {
      const l = q.locate(sym.info);
      return [{ path: l.file, start: l.start, end: l.end }];
    }
    case 'class': {
      if (!sym.info) return [];
      const l = q.locate(sym.info);
      return [{ path: l.file, start: l.start, end: l.end }];
    }
    case 'member': {
      if (!sym.entry.member || !sym.entry.member.owner.file) return [];
      const l = q.locate(sym.entry.member);
      return [{ path: l.file, start: l.start, end: l.end }];
    }
    case 'resource': {
      if (sym.decl) return [];
      const vis = env.p.res.visibleAt(env.path, env.doc, sym.at, 'dynamic', env.p.env());
      const hit = vis.map.get(sym.id);
      const list = hit ? [hit.entry, ...hit.shadowed.slice(0, 0)] : env.p.res.findEntries(sym.id);
      return list.map((e) => ({ path: e.file, start: e.keyStart, end: e.keyEnd }));
    }
    case 'name': {
      if (sym.decl) return [];
      const out: Loc[] = [];
      for (const e of env.doc.elements) {
        const a = nameAttr(e);
        if (a && a.value === sym.name && !e.isPropertyElement) out.push({ path: env.path, start: a.valueRange.start, end: a.valueRange.end });
      }
      return out;
    }
    case 'handler': {
      if (!sym.cls) return [];
      const m = q.membersOf(sym.cls, { inherited: true, kinds: ['method'] }).find((x) => x.member.name === sym.name);
      if (!m) return [];
      const l = q.locate(m.member);
      return [{ path: l.file, start: l.start, end: l.end }];
    }
    case 'file':
      return sym.path ? [{ path: sym.path, start: 0, end: 0 }] : [];
    default:
      return [];
  }
}

export const elementName = (el: XamlElement): string | undefined => nameOf(el);
export { findAttribute };
