import { detachString } from '@/core/strings';
import { intern, K_ID, K_PUNCT, tokenize, type Tok } from './tokenizer';
import type { Access, CsAttribute, CsFileInfo, CsMember, CsParam, CsType, MemberKind } from './types';

export const MODS = new Set(['public', 'private', 'protected', 'internal', 'static', 'abstract', 'sealed', 'partial', 'override', 'virtual', 'async', 'readonly', 'const', 'new', 'extern', 'unsafe', 'required', 'volatile', 'file', 'ref', 'fixed', 'closed']);
export const STRONG_MODS = new Set(['public', 'private', 'protected', 'internal', 'static', 'abstract', 'sealed', 'override', 'virtual', 'readonly', 'const', 'extern', 'unsafe', 'volatile']);
export const TYPE_KW = new Set(['class', 'struct', 'interface', 'enum', 'delegate', 'record']);
export const PARAM_MODS = new Set(['this', 'ref', 'out', 'in', 'params', 'scoped', 'readonly']);
export const DP_RE = /Register(Attached)?(?:ReadOnly)?\s*\(\s*(?:nameof\s*\(\s*(?:[^\s"()]*\.)?([^\s"()]+)\s*\)|"([^"]+)")\s*,\s*typeof\s*\(\s*([^()]+?)\s*\)/u;
export const RE_RE = /RegisterRoutedEvent\s*\(\s*(?:nameof\s*\(\s*(?:[^\s"()]*\.)?([^\s"()]+)\s*\)|"([^"]+)")/u;

export const isP = (t: Tok | undefined, c: string): boolean => !!t && t.k === K_PUNCT && t.t === c;
export const isId = (t: Tok | undefined, c: string): boolean => !!t && t.k === K_ID && t.t === c;

/** First line of an XML doc `<summary>` (or of the plain text). */
export function summarize(doc: string | undefined): string {
  if (!doc) return '';
  const m = /<summary>([\s\S]*?)<\/summary>/.exec(doc);
  const body = (m ? m[1] : doc).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return detachString(body.length > 240 ? `${body.slice(0, 237)}…` : body);
}

export function accessOf(m: Set<string>, dflt: Access): Access {
  if (m.has('public')) return 'public';
  if (m.has('protected')) return 'protected';
  if (m.has('internal')) return 'internal';
  if (m.has('private')) return 'private';
  return dflt;
}

export const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Shared token plumbing of the declaration parser: bracket matching, text slices, attribute and parameter lists. */
export abstract class ParserBase {
  readonly toks: Tok[];
  readonly info: CsFileInfo;
  /** Receiver type text while parsing the body of a C# 14 `extension(...)` block, else ''. */
  protected extRecv = '';

  constructor(readonly path: string, readonly src: string, stamp: string) {
    void intern;
    this.toks = tokenize(src);
    this.info = { path, usings: [], namespaces: [], types: [], assemblyAttrs: [], size: src.length, stamp };
  }

  protected close(i: number): number {
    const t = this.toks;
    const open = t[i].t;
    const cl = open === '(' ? ')' : open === '[' ? ']' : '}';
    let d = 0;
    for (let j = i; j < t.length; j++) {
      const x = t[j];
      if (x.k !== K_PUNCT) continue;
      if (x.t === open) d++;
      else if (x.t === cl && --d === 0) return j;
    }
    return t.length - 1;
  }

  protected text(from: number, to: number): string {
    if (to <= from) return '';
    return detachString(this.src.slice(this.toks[from].s, this.toks[to - 1].e).replace(/\s+/g, ' '));
  }

  protected scope(from: number, to: number, owner: CsType | null): void {
    let i = from;
    while (i < to) {
      const next = this.declare(i, to, owner);
      i = next > i ? next : i + 1;
    }
  }

  protected skipStatement(i: number, to: number): number {
    const t = this.toks;
    for (let j = i; j < to; j++) {
      const x = t[j];
      if (x.k !== K_PUNCT) continue;
      if (x.t === ';') return j + 1;
      if (x.t === '{') return this.close(j) + 1;
      if (x.t === '(' || x.t === '[') j = this.close(j);
    }
    return to;
  }

  /** Index after the `;` that ends the expression starting at `i` (brackets are skipped as units). */
  protected skipExpr(i: number, to: number): number {
    const t = this.toks;
    for (let j = i; j < to; j++) {
      const x = t[j];
      if (x.k !== K_PUNCT) continue;
      if (x.t === ';') return j + 1;
      if (x.t === '(' || x.t === '[' || x.t === '{') j = this.close(j);
    }
    return to;
  }

  protected attrList(from: number, to: number, out: CsAttribute[]): void {
    const t = this.toks;
    let a = from;
    let angle = 0;
    for (let j = from; j <= to; j++) {
      if (j < to && (angle > 0 || !isP(t[j], ','))) {
        if (isP(t[j], '(')) j = this.close(j);
        else if (isP(t[j], '<')) angle++;
        else if (isP(t[j], '>')) angle = Math.max(0, angle - 1);
        continue;
      }
      angle = 0;
      let k = a;
      let target = '';
      if (t[k] && t[k].k === K_ID && isP(t[k + 1], ':')) {
        target = t[k].t;
        k += 2;
      }
      let name = '';
      while (k < j && (t[k].k === K_ID || isP(t[k], '.'))) {
        if (t[k].k === K_ID) name = t[k].t;
        k++;
      }
      if (name) {
        if (name.length > 9 && name.endsWith('Attribute')) name = name.slice(0, -9);
        const typeArgs: string[] = [];
        if (isP(t[k], '<')) {
          let depth = 0;
          let from2 = k + 1;
          for (; k < j; k++) {
            if (isP(t[k], '<')) depth++;
            else if (isP(t[k], '>') && --depth === 0) break;
            else if (depth === 1 && isP(t[k], ',')) {
              typeArgs.push(this.text(from2, k));
              from2 = k + 1;
            }
          }
          typeArgs.push(this.text(from2, k));
          k++;
        }
        let args = '';
        if (isP(t[k], '(')) {
          const c = this.close(k);
          args = detachString(this.src.slice(t[k].e, t[c].s).trim());
        }
        out.push({ name: intern(name), args, target, start: t[a].s, ...(typeArgs.length ? { typeArgs } : {}) });
      }
      a = j + 1;
    }
  }

  protected params(from: number, to: number): CsParam[] {
    const t = this.toks;
    const out: CsParam[] = [];
    let a = from;
    let angle = 0;
    for (let j = from; j <= to; j++) {
      if (j === to || (angle === 0 && isP(t[j], ','))) {
        let s = a;
        while (s < j && isP(t[s], '[')) s = this.close(s) + 1;
        while (s < j && t[s].k === K_ID && PARAM_MODS.has(t[s].t) && s + 2 < j + 1) s++;
        let e = j;
        for (let q = s; q < j; q++) {
          if (isP(t[q], '=')) {
            e = q;
            break;
          }
          if (isP(t[q], '(') || isP(t[q], '[')) q = this.close(q);
        }
        if (e - s >= 2 && t[e - 1].k === K_ID) out.push({ type: this.text(s, e - 1), name: t[e - 1].t });
        a = j + 1;
        continue;
      }
      const x = t[j];
      if (x.k !== K_PUNCT) continue;
      if (x.t === '<') angle++;
      else if (x.t === '>') angle = Math.max(0, angle - 1);
      else if (x.t === '(' || x.t === '[') j = this.close(j);
    }
    return out;
  }

  protected mk(owner: CsType, kind: MemberKind, name: string, type: string, nameTok: Tok, m: Set<string>, attrs: CsAttribute[], doc: string): CsMember {
    const access = accessOf(m, owner.kind === 'interface' ? 'public' : 'private');
    const member: CsMember = {
      kind, name: intern(name), type: intern(type), access, isStatic: m.has('static') || m.has('const'), isAbstract: m.has('abstract'), isPartial: m.has('partial'),
      required: m.has('required'), canRead: true, canWrite: kind === 'field' ? !m.has('readonly') && !m.has('const') : false, initOnly: false, isAsync: m.has('async'), attached: false,
      params: [], attrs, doc: summarize(doc), nameStart: nameTok.s, nameEnd: nameTok.e, source: 'declared', owner,
    };
    if (this.extRecv) {
      member.extensionOf = this.extRecv;
      (this.info.extMembers ??= []).push(member);
    }
    owner.members.push(member);
    return member;
  }

  protected abstract declare(i0: number, to: number, owner: CsType | null): number;
}
