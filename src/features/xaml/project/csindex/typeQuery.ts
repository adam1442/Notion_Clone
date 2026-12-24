import { builtinFor, isDictionaryName, isKnownFrameworkName, normalizeBuiltinName, type BuiltinType } from './builtins';
import type { CsIndex } from './csIndex';
import type { CsLocation, CsMember, CsType, MemberInfo, MemberKind, TypeInfo } from './types';

export interface TyCtx {
  file: string;
  ns: string;
  typeFull?: string;
}

/** A resolved (or partially resolved) type reference: text + context + whatever it maps to. */
export interface Ty {
  text: string;
  /** Normalised simple name (`List`, `string`, `Customer`). */
  name: string;
  args: string[];
  info?: TypeInfo;
  builtin?: BuiltinType;
  ctx: TyCtx;
}

export interface MembersOptions {
  inherited?: boolean;
  kinds?: MemberKind[];
  publicOnly?: boolean;
  includeStatic?: boolean;
}

const lastSeg = (s: string): string => {
  const g = s.indexOf('<');
  const b = g < 0 ? s : s.slice(0, g);
  return b.slice(b.lastIndexOf('.') + 1);
};

export function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let a = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '<' || c === '(' || c === '[') depth++;
    else if (c === '>' || c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(a, i).trim());
      a = i + 1;
    }
  }
  const last = s.slice(a).trim();
  if (last) out.push(last);
  return out;
}

const substitute = (type: string, subst: Map<string, string>): string => (subst.size ? type.replace(/(?<![\w.])[A-Za-z_]\w*(?![\w.])/g, (w) => subst.get(w) ?? w) : type);

const FAKE_OWNER = { kind: 'class', name: '', fullName: '', ns: '', members: [], bases: [], attrs: [], dcHints: [] } as unknown as CsType;

function synth(name: string, type: string): CsMember {
  return {
    kind: 'property', name, type, access: 'public', isStatic: false, isAbstract: false, isPartial: false, required: false, canRead: true, canWrite: false, initOnly: false,
    isAsync: false, attached: false, params: [], attrs: [], doc: '', nameStart: 0, nameEnd: 0, source: 'declared', owner: FAKE_OWNER,
  };
}

/** Base classes that the C# sources do not state (WPF: the XAML root element of an `x:Class`). */
export interface ImplicitBases {
  version(): number;
  baseOf(info: TypeInfo): string | undefined;
}

interface Cached {
  version: number;
  implicit: number;
  members: MemberInfo[];
  open: boolean;
}

export class TypeQuery {
  private readonly cache = new Map<string, Cached>();
  private xmlnsCache: { v: number; defs: Map<string, string[]>; prefixes: Map<string, string> } | null = null;

  implicit?: ImplicitBases;

  constructor(readonly index: CsIndex) {}

  /** True when a declared base of `info` is (or may be) a class, not an interface. */
  private hasClassBase(info: TypeInfo): boolean {
    return info.bases.some((b) => {
      const hit = this.resolveTypeName(b, this.ctxOf(info));
      if (hit) return hit.kind !== 'interface' && hit.fullName !== info.fullName;
      const simple = lastSeg(b);
      return !/^I[A-Z]/.test(simple) && simple !== 'object' && simple !== 'Object';
    });
  }

  /** Declared bases plus the implicit one of a partial class without a base class. */
  basesOf(info: TypeInfo): string[] {
    if (!this.implicit || !info.isPartial || info.kind !== 'class') return info.bases;
    // the map lookup first: most partial classes have no XAML, so their bases need not be resolved
    const extra = this.implicit.baseOf(info);
    return extra && !this.hasClassBase(info) ? [...info.bases, extra] : info.bases;
  }

  findType(fullName: string): TypeInfo | undefined {
    return this.index.getType(fullName);
  }

  allNamespaces(): string[] {
    return this.index.allNamespaces();
  }

  typesInNamespace(ns: string): TypeInfo[] {
    return this.index.typesIn(ns);
  }

  ctxOf(info: TypeInfo): TyCtx {
    return { file: info.primary.file, ns: info.ns, typeFull: info.fullName };
  }

  /** Resolves a (possibly qualified, possibly generic) type name with the scoping rules of the file it was written in. */
  resolveTypeName(name: string, ctx: TyCtx): TypeInfo | undefined {
    let n = name.trim().replace(/^global::/, '');
    const lt = n.indexOf('<');
    if (lt >= 0) n = n.slice(0, lt);
    if (!n) return undefined;
    const idx = this.index;
    if (n.includes('.')) {
      const direct = idx.getType(n);
      if (direct) return direct;
    }
    const file = idx.fileInfo(ctx.file);
    const first = n.split('.')[0];
    if (file) {
      for (const u of file.usings) {
        if (u.alias === first) {
          const t = idx.getType(u.ns + n.slice(first.length));
          if (t) return t;
        }
      }
    }
    const global = idx.globalAlias(first);
    if (global) {
      const t = idx.getType(global + n.slice(first.length));
      if (t) return t;
    }
    if (ctx.typeFull) {
      for (let cur = ctx.typeFull; cur; ) {
        const t = idx.getType(`${cur}.${n}`);
        if (t) return t;
        const d = cur.lastIndexOf('.');
        cur = d < 0 ? '' : cur.slice(0, d);
      }
    }
    for (let cur = ctx.ns; ; ) {
      const t = idx.getType(cur ? `${cur}.${n}` : n);
      if (t) return t;
      if (!cur) break;
      const d = cur.lastIndexOf('.');
      cur = d < 0 ? '' : cur.slice(0, d);
    }
    const usings = new Set<string>(idx.globalUsings());
    if (file) for (const u of file.usings) if (!u.alias && !u.isStatic) usings.add(u.ns);
    for (const u of usings) {
      const t = idx.getType(`${u}.${n}`);
      if (t) return t;
    }
    if (!n.includes('.')) {
      const same = idx.typesByName(n);
      if (same.length === 1) return same[0];
    }
    return undefined;
  }

  resolveTypeText(text: string, ctx: TyCtx): Ty {
    let s = text.trim().replace(/^global::/, '');
    while (s.endsWith('?')) s = s.slice(0, -1).trim();
    const base: Ty = { text: s, name: s, args: [], ctx };
    if (!s || s.startsWith('(')) return base;
    if (s.endsWith(']')) {
      const inner = s.replace(/\[[,\s]*\]$/, '');
      return { ...base, name: 'Array', args: [inner], builtin: builtinFor('Array') };
    }
    const lt = s.indexOf('<');
    const nameOnly = lt < 0 ? s : s.slice(0, lt);
    const args = lt < 0 ? [] : splitTopLevel(s.slice(lt + 1, s.lastIndexOf('>') < 0 ? undefined : s.lastIndexOf('>')));
    const simple = lastSeg(nameOnly);
    const info = this.resolveTypeName(nameOnly, ctx);
    const builtin = info ? undefined : builtinFor(simple);
    return { text: s, name: info ? info.name : normalizeBuiltinName(simple), args, info, builtin, ctx };
  }

  tyOf(info: TypeInfo): Ty {
    return { text: info.name, name: info.name, args: [], info, ctx: this.ctxOf(info) };
  }

  typeOfMember(m: CsMember): Ty {
    const o = m.owner;
    return this.resolveTypeText(m.type, { file: o.file, ns: o.ns, typeFull: o.fullName });
  }

  /** Members of a type including inherited ones (unless disabled). `open` = some base could not be resolved. */
  membersOfAll(info: TypeInfo): { members: MemberInfo[]; open: boolean } {
    const hit = this.cache.get(info.fullName);
    const implicit = this.implicit?.version() ?? 0;
    if (hit && hit.version === this.index.version && hit.implicit === implicit) return hit;
    const members: MemberInfo[] = [];
    let open = false;
    const seen = new Set<string>();
    /** `subst`: the type arguments the deriving class gave for `t`'s type parameters. */
    const visit = (t: TypeInfo, inherited: boolean, subst: Map<string, string>): void => {
      if (seen.has(t.fullName)) return;
      seen.add(t.fullName);
      for (const m of t.members) {
        if (m.extensionOf || (inherited && m.kind === 'ctor')) continue;
        const type = substitute(m.type, subst);
        members.push({ member: type === m.type ? m : { ...m, type }, declaringName: t.name, inherited });
      }
      for (const m of this.index.extensionMembersFor(t.name)) members.push({ member: m, declaringName: m.owner.name, inherited: true });
      for (const b of this.basesOf(t)) {
        const ty = this.resolveTypeText(b, this.ctxOf(t));
        if (ty.info) {
          const args = new Map<string, string>();
          const ctx = this.ctxOf(t);
          ty.info.generics.forEach((g, i) => {
            if (ty.args[i]) args.set(g, this.qualify(substitute(ty.args[i], subst), ctx));
          });
          visit(ty.info, true, args);
        }
        else if (ty.builtin) {
          for (const [n, type] of ty.builtin.members) members.push({ member: synth(n, type), declaringName: ty.builtin.name, inherited: true });
          if (!ty.builtin.closed) open = true;
        } else if (t.kind === 'interface' || /^I[A-Z]/.test(lastSeg(b))) {
          if (t.kind === 'interface' && !isKnownFrameworkName(lastSeg(b))) open = true;
        } else open = true;
      }
    };
    visit(info, false, new Map());
    const res = { version: this.index.version, implicit, members, open };
    this.cache.set(info.fullName, res);
    return res;
  }

  /** Project type names in `text` made fully qualified, so they resolve from any file. */
  private qualify(text: string, ctx: TyCtx): string {
    return text.replace(/(?<![\w.])[A-Za-z_][\w.]*/g, (name) => this.resolveTypeName(name, ctx)?.fullName ?? name);
  }

  membersOf(info: TypeInfo, opts: MembersOptions = {}): MemberInfo[] {
    const all = this.membersOfAll(info).members;
    const inherited = opts.inherited ?? true;
    const seen = new Set<string>();
    const out: MemberInfo[] = [];
    for (const mi of all) {
      if (!inherited && mi.inherited) continue;
      if (opts.kinds && !opts.kinds.includes(mi.member.kind)) continue;
      if (opts.publicOnly && mi.member.access !== 'public' && mi.member.access !== 'internal') continue;
      if (opts.includeStatic === false && mi.member.isStatic) continue;
      const k = `${mi.member.kind === 'method' ? 'm' : 'p'}:${mi.member.name}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(mi);
    }
    return out;
  }

  findMember(info: TypeInfo, name: string): MemberInfo | undefined {
    return this.membersOfAll(info).members.find((m) => m.member.name === name && m.member.kind !== 'ctor');
  }

  /** True when a member lookup failure on this type is not conclusive (unknown or framework bases). */
  isOpen(info: TypeInfo): boolean {
    return this.membersOfAll(info).open;
  }

  /** Whether `info` derives from / implements a type whose simple name is `simple` (follows index types and builtins). */
  inheritsFrom(info: TypeInfo, simple: string, depth = 0): boolean {
    if (depth > 12) return false;
    for (const b of this.basesOf(info)) {
      if (lastSeg(b) === simple) return true;
      const ty = this.resolveTypeText(b, this.ctxOf(info));
      if (ty.info && this.inheritsFrom(ty.info, simple, depth + 1)) return true;
      if (ty.builtin?.bases?.includes(simple)) return true;
    }
    return false;
  }

  derivedFrom(simple: string): TypeInfo[] {
    const out: TypeInfo[] = [];
    for (const t of this.index.allTypes()) if (t.kind !== 'interface' && this.inheritsFrom(t, simple)) out.push(t);
    return out;
  }

  /** Element type of a collection-like type (`ObservableCollection<X>` → X). */
  elementTypeOf(ty: Ty, depth = 0): Ty | undefined {
    if (depth > 8) return undefined;
    if (ty.builtin?.sequence && ty.args.length >= 1) return this.resolveTypeText(ty.args[0], ty.ctx);
    if (isDictionaryName(ty.name) && ty.args.length === 2) return this.resolveTypeText(`KeyValuePair<${ty.args.join(', ')}>`, ty.ctx);
    if (ty.builtin?.name === 'Dictionary' && ty.args.length === 2) return this.resolveTypeText(`KeyValuePair<${ty.args.join(', ')}>`, ty.ctx);
    if (ty.info) {
      for (const b of ty.info.bases) {
        const e = this.elementTypeOf(this.resolveTypeText(b, this.ctxOf(ty.info)), depth + 1);
        if (e) return e;
      }
    }
    return undefined;
  }

  locate(sym: TypeInfo | CsMember): CsLocation {
    if ('members' in sym) return { file: sym.primary.file, start: sym.primary.nameStart, end: sym.primary.nameEnd };
    return { file: sym.owner.file, start: sym.nameStart, end: sym.nameEnd };
  }

  private xmlns(): { defs: Map<string, string[]>; prefixes: Map<string, string> } {
    if (this.xmlnsCache && this.xmlnsCache.v === this.index.version) return this.xmlnsCache;
    const defs = new Map<string, string[]>();
    const prefixes = new Map<string, string>();
    for (const f of this.index.allFiles()) {
      for (const a of f.assemblyAttrs) {
        const m = /"([^"]*)"\s*,\s*"([^"]*)"/.exec(a.args);
        if (!m) continue;
        if (a.name === 'XmlnsDefinition') defs.set(m[1], [...(defs.get(m[1]) ?? []), m[2]]);
        else if (a.name === 'XmlnsPrefix') prefixes.set(m[1], m[2]);
      }
    }
    this.xmlnsCache = { v: this.index.version, defs, prefixes };
    return this.xmlnsCache;
  }

  /** CLR namespaces an xmlns URI maps to (`clr-namespace:` forms and `[XmlnsDefinition]` URIs). */
  namespacesForUri(uri: string): string[] | undefined {
    if (uri.startsWith('clr-namespace:')) {
      const rest = uri.slice('clr-namespace:'.length);
      const semi = rest.indexOf(';');
      return [(semi < 0 ? rest : rest.slice(0, semi)).trim()];
    }
    return this.xmlns().defs.get(uri);
  }

  xmlnsUris(): { uri: string; prefix?: string }[] {
    const { defs, prefixes } = this.xmlns();
    return Array.from(defs.keys(), (uri) => ({ uri, prefix: prefixes.get(uri) }));
  }
}
