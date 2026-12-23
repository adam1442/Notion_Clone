import { applyToolkit } from './toolkit';
import { accessOf, isId, isP, MODS, ParserBase, STRONG_MODS, summarize } from './parserBase';
import { MemberParser } from './parserMembers';
import { intern, K_ID, K_PUNCT, type Tok } from './tokenizer';
import type { CsAttribute, CsFileInfo, CsType, TypeKind } from './types';

class Parser extends MemberParser {
  private curNs = '';

  run(): void {
    this.scope(0, this.toks.length, null);
    if (this.src.includes('Resource')) {
      const re = /(?:FindResource|TryFindResource)\s*\(\s*"([^"]+)"|SetResourceReference\s*\([^,()]+,\s*"([^"]+)"|Resources\s*\[\s*"([^"]+)"\s*\]/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(this.src))) (this.info.resKeys ??= []).push(m[1] ?? m[2] ?? m[3]);
    }
  }

  protected override declare(i0: number, to: number, owner: CsType | null): number {
    const t = this.toks;
    let i = i0;
    if (isP(t[i], ';')) return i + 1;
    if (isP(t[i], '}')) return i + 1;
    const doc = t[i].doc ?? '';
    const attrs: CsAttribute[] = [];
    while (i < to && isP(t[i], '[')) {
      const c = this.close(i);
      this.attrList(i + 1, c, attrs);
      i = c + 1;
    }
    for (const a of attrs) if (a.target === 'assembly') this.info.assemblyAttrs.push(a);
    const mods = new Set<string>();
    while (i < to && t[i].k === K_ID && MODS.has(t[i].t)) {
      const nx = t[i + 1];
      if (!nx || (nx.k === K_PUNCT && ['=', ';', ',', '{', '=>', ')'].includes(nx.t))) break;
      if (nx.k === K_PUNCT && nx.t === '(' && !STRONG_MODS.has(t[i].t)) break;
      mods.add(t[i].t);
      i++;
    }
    const x = t[i];
    if (!x || i >= to) return i;
    if (x.k === K_ID) {
      switch (x.t) {
        case 'namespace': return this.namespaceDecl(i, to);
        case 'using': return this.usingDecl(i, to, false);
        case 'global': if (isId(t[i + 1], 'using')) return this.usingDecl(i + 1, to, true); break;
        case 'extern': if (isId(t[i + 1], 'alias')) return this.skipStatement(i, to); break;
        case 'delegate': return this.delegateDecl(i, to, owner, mods, doc);
        case 'union':
          if (t[i + 1]?.k === K_ID && (isP(t[i + 2], '(') || isP(t[i + 2], '<') || isP(t[i + 2], '{') || isP(t[i + 2], ':'))) return this.typeDecl(i, to, owner, mods, attrs, doc);
          break;
        case 'extension':
          if (owner && (isP(t[i + 1], '(') || isP(t[i + 1], '<'))) return this.extensionBlock(i, to, owner);
          break;
        case 'record': if (t[i + 1]?.k === K_ID) return this.typeDecl(i, to, owner, mods, attrs, doc); break;
        case 'class': case 'struct': case 'interface': case 'enum':
          if (t[i + 1]?.k === K_ID) return this.typeDecl(i, to, owner, mods, attrs, doc);
          break;
        default: break;
      }
    }
    if (!owner) return this.skipStatement(i, to);
    if (owner.kind === 'enum') return this.enumMember(i, to, owner, attrs, doc);
    return this.memberDecl(i, to, owner, mods, attrs, doc);
  }

  protected qualified(i: number): { name: string; next: number } {
    const t = this.toks;
    let name = '';
    let j = i;
    while (t[j] && (t[j].k === K_ID || isP(t[j], '.') || isP(t[j], ':'))) {
      name += t[j].t;
      j++;
    }
    return { name, next: j };
  }

  protected namespaceDecl(i: number, to: number): number {
    const t = this.toks;
    const { name, next } = this.qualified(i + 1);
    const full = this.curNs ? `${this.curNs}.${name}` : name;
    if (!this.info.namespaces.includes(full)) this.info.namespaces.push(intern(full));
    if (isP(t[next], ';')) {
      this.curNs = full;
      return next + 1;
    }
    if (isP(t[next], '{')) {
      const c = this.close(next);
      const saved = this.curNs;
      this.curNs = full;
      this.scope(next + 1, Math.min(c, to), null);
      this.curNs = saved;
      return c + 1;
    }
    return next;
  }

  protected usingDecl(i: number, to: number, isGlobal: boolean): number {
    const t = this.toks;
    const startTok = isGlobal ? t[i - 1] : t[i];
    let j = i + 1;
    while (j < to && !isP(t[j], ';') && !isP(t[j], '{') && !isP(t[j], '(')) j++;
    if (!isP(t[j], ';')) return this.skipStatement(i, to);
    let k = i + 1;
    let isStatic = false;
    if (isId(t[k], 'static')) {
      isStatic = true;
      k++;
    }
    let alias = '';
    if (t[k]?.k === K_ID && isP(t[k + 1], '=')) {
      alias = t[k].t;
      k += 2;
    }
    const ns = this.text(k, j).replace(/\s+/g, '').replace(/^global::/, '');
    if (ns && /^[^\s=(){}]+$/.test(ns) && !isId(t[i + 1], 'var')) this.info.usings.push({ ns: intern(ns), alias, isStatic, isGlobal, start: startTok.s, end: t[j].e });
    return j + 1;
  }

  protected newType(kind: TypeKind, name: Tok, owner: CsType | null, mods: Set<string>, attrs: CsAttribute[], doc: string): CsType {
    const ns = owner ? owner.ns : this.curNs;
    const base = owner ? owner.fullName : this.curNs;
    const ty: CsType = {
      kind, name: intern(name.t), fullName: intern(base ? `${base}.${name.t}` : name.t), ns, generics: [], access: accessOf(mods, owner ? 'private' : 'internal'),
      isPartial: mods.has('partial'), isStatic: mods.has('static'), isAbstract: mods.has('abstract'), isSealed: mods.has('sealed'), bases: [], attrs, members: [],
      file: this.path, nameStart: name.s, nameEnd: name.e, bodyStart: -1, bodyEnd: -1, doc: summarize(doc), parentFull: owner ? owner.fullName : '', primaryParams: undefined, dcHints: [], info: this.info,
    };
    if (mods.has('closed')) {
      ty.isClosed = true;
      ty.isAbstract = true;
    }
    this.info.types.push(ty);
    return ty;
  }

  protected delegateDecl(i: number, to: number, owner: CsType | null, mods: Set<string>, doc: string): number {
    const t = this.toks;
    let j = i + 1;
    while (j < to && !isP(t[j], '(') && !isP(t[j], ';')) j++;
    if (!isP(t[j], '(')) return j;
    let n = j - 1;
    if (isP(t[n], '>')) {
      let d = 0;
      for (; n > i; n--) {
        if (isP(t[n], '>')) d++;
        else if (isP(t[n], '<') && --d === 0) break;
      }
      n--;
    }
    if (n > i && t[n].k === K_ID) {
      const ty = this.newType('delegate', t[n], owner, mods, [], doc);
      ty.primaryParams = this.params(j + 1, this.close(j));
    }
    return this.skipStatement(j, to);
  }

  protected typeDecl(i: number, to: number, owner: CsType | null, mods: Set<string>, attrs: CsAttribute[], doc: string): number {
    const t = this.toks;
    let j = i;
    let kind = t[i].t as TypeKind;
    if (t[i].t === 'record') {
      j++;
      kind = 'record';
      if (isId(t[j], 'struct')) {
        kind = 'recordStruct';
        j++;
      } else if (isId(t[j], 'class')) j++;
    } else j++;
    const nameTok = t[j];
    if (!nameTok || nameTok.k !== K_ID) return j;
    const ty = this.newType(kind, nameTok, owner, mods, attrs, doc);
    j++;
    if (isP(t[j], '<')) {
      let d = 0;
      for (; j < to; j++) {
        if (isP(t[j], '<')) d++;
        else if (isP(t[j], '>') && --d === 0) break;
        else if (t[j].k === K_ID && !isId(t[j], 'in') && !isId(t[j], 'out') && (isP(t[j - 1], '<') || isP(t[j - 1], ',') || isId(t[j - 1], 'in') || isId(t[j - 1], 'out'))) ty.generics.push(t[j].t);
      }
      j++;
    }
    if (isP(t[j], '(')) {
      const c = this.close(j);
      if (kind === 'union') ty.cases = this.unionCases(j + 1, c);
      else ty.primaryParams = this.params(j + 1, c);
      j = c + 1;
    }
    if (isP(t[j], ':')) {
      j++;
      let a = j;
      let angle = 0;
      for (; j <= to; j++) {
        const x = t[j];
        const end = j >= to || !x || (angle === 0 && (isP(x, '{') || isP(x, ';') || isId(x, 'where')));
        if (end || (angle === 0 && isP(x, ','))) {
          this.addBase(ty, a, j);
          a = j + 1;
          if (end) break;
          continue;
        }
        if (isP(x, '<')) angle++;
        else if (isP(x, '>')) angle = Math.max(0, angle - 1);
        else if (isP(x, '(')) j = this.close(j);
      }
    }
    while (j < to && !isP(t[j], '{') && !isP(t[j], ';')) j++;
    if (ty.primaryParams && kind !== 'delegate' && (kind === 'record' || kind === 'recordStruct')) {
      for (const p of ty.primaryParams) {
        const m = this.mk(ty, 'property', p.name, p.type, nameTok, new Set(['public']), [], '');
        m.canWrite = false;
        m.initOnly = true;
      }
    }
    if (kind === 'union') {
      // C# 15 unions expose the wrapped instance as `Value` (object?); keep the cases for tooling.
      const v = this.mk(ty, 'property', 'Value', 'object?', nameTok, new Set(['public']), [], '');
      v.source = 'generated';
    }
    if (isP(t[j], '{')) {
      const c = this.close(j);
      ty.bodyStart = t[j].s;
      ty.bodyEnd = t[c]?.s ?? this.src.length;
      this.scope(j + 1, Math.min(c, to), ty);
      return c + 1;
    }
    return j + 1;
  }

  /** `Cat, Dog<int>, string?` → ['Cat', 'Dog<int>', 'string?'] (also tolerates names: `Cat c`). */
  protected unionCases(from: number, to: number): string[] {
    const t = this.toks;
    const out: string[] = [];
    let a = from;
    let angle = 0;
    for (let j = from; j <= to; j++) {
      if (j === to || (angle === 0 && isP(t[j], ','))) {
        if (j > a) out.push(intern(this.text(a, j)));
        a = j + 1;
        continue;
      }
      if (isP(t[j], '<')) angle++;
      else if (isP(t[j], '>')) angle = Math.max(0, angle - 1);
      else if (isP(t[j], '(') || isP(t[j], '[')) j = this.close(j);
    }
    return out;
  }

  /** C# 14 `extension<T>(Receiver r) where … { members }`: members are indexed as extension members of `Receiver`. */
  protected extensionBlock(i: number, to: number, owner: CsType): number {
    const t = this.toks;
    let j = i + 1;
    if (isP(t[j], '<')) {
      let d = 0;
      for (; j < to; j++) {
        if (isP(t[j], '<')) d++;
        else if (isP(t[j], '>') && --d === 0) break;
      }
      j++;
    }
    if (!isP(t[j], '(')) return this.skipStatement(i, to);
    const pc = this.close(j);
    let s = j + 1;
    while (s < pc && t[s].k === K_ID && ['ref', 'in', 'scoped', 'readonly', 'this'].includes(t[s].t) && s + 1 < pc) s++;
    let e = pc;
    if (pc - s >= 2 && t[pc - 1].k === K_ID && !isP(t[pc - 2], '.') && !isP(t[pc - 2], '<') && !isP(t[pc - 2], ',')) e = pc - 1;
    const recv = this.text(s, e);
    let k = pc + 1;
    while (k < to && !isP(t[k], '{') && !isP(t[k], ';')) k++;
    if (!isP(t[k], '{')) return k + 1;
    const c = this.close(k);
    const saved = this.extRecv;
    this.extRecv = recv ? intern(recv) : '';
    try {
      this.scope(k + 1, Math.min(c, to), owner);
    } finally {
      this.extRecv = saved;
    }
    return c + 1;
  }

  protected addBase(ty: CsType, a: number, b: number): void {
    const t = this.toks;
    const parts: string[] = [];
    for (let k = a; k < b; k++) {
      if (isP(t[k], '(')) {
        k = this.close(k);
        continue;
      }
      parts.push(t[k].t || this.src.slice(t[k].s, t[k].e));
    }
    const s = parts.join('').replace(/^global::/, '');
    if (s) ty.bases.push(intern(s));
  }

  protected enumMember(i: number, to: number, owner: CsType, attrs: CsAttribute[], doc: string): number {
    const t = this.toks;
    let j = i;
    if (t[j].k === K_ID) {
      const m = this.mk(owner, 'enumMember', t[j].t, owner.fullName, t[j], new Set(['public', 'static']), attrs, doc);
      m.canWrite = false;
    }
    for (; j < to; j++) {
      if (isP(t[j], ',')) return j + 1;
      if (isP(t[j], '(') || isP(t[j], '[') || isP(t[j], '{')) j = this.close(j);
    }
    return to;
  }

}

/** Parses one C# file into a declaration index. Never throws; garbage in → whatever declarations could be recognised. */
export function parseCs(path: string, src: string, stamp = ''): CsFileInfo {
  const p = new Parser(path, src, stamp);
  try {
    p.run();
  } catch {
    /* tolerant by contract: keep what was found */
  }
  applyToolkit(p.info.types);
  return p.info;
}
