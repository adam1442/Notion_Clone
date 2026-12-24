import { DP_RE, escapeRe, isId, isP, ParserBase, RE_RE } from './parserBase';
import { K_ID, K_PUNCT, type Tok } from './tokenizer';
import type { Access, CsAttribute, CsParam, CsType, MemberKind } from './types';
import type { CsMember } from './types';

/** Member declarations: methods, constructors, properties, indexers, events, fields, dependency properties. */
export abstract class MemberParser extends ParserBase {
  protected accessors(open: number, close: number): { get: boolean; set: boolean; init: boolean; setAccess: Access } {
    const t = this.toks;
    const r = { get: false, set: false, init: false, setAccess: 'public' as Access };
    let k = open + 1;
    while (k < close) {
      while (isP(t[k], '[')) k = this.close(k) + 1;
      let acc: Access = 'public';
      while (t[k]?.k === K_ID && ['private', 'protected', 'internal', 'public'].includes(t[k].t)) {
        acc = t[k].t as Access;
        k++;
      }
      const n = t[k]?.t;
      if (n === 'get') r.get = true;
      else if (n === 'set') {
        r.set = true;
        r.setAccess = acc;
      } else if (n === 'init') {
        r.init = true;
        r.setAccess = acc;
      }
      k++;
      if (isP(t[k], '{')) k = this.close(k) + 1;
      else if (isP(t[k], '=>')) k = this.skipExpr(k + 1, close);
      else if (isP(t[k], ';')) k++;
      else if (k < close && t[k - 1].k === K_PUNCT) k++;
    }
    return r;
  }

  protected scanDataContext(bs: number, be: number, owner: CsType): void {
    const t = this.toks;
    const from = t[bs].e;
    const to = t[be]?.s ?? this.src.length;
    if (this.src.indexOf('DataContext', from) < 0 || this.src.indexOf('DataContext', from) >= to) return;
    const body = this.src.slice(from, to);
    const re = /DataContext\s*=\s*([^;]+);/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body))) {
      const rhs = m[1].trim();
      const hints = owner.dcHints;
      const mNew = /^(?:\(\s*[\w.<>]+\s*\)\s*)?new\s+([\w.]+)/u.exec(rhs);
      const mGen = /^[\w.]+\.\w+<\s*([\w.]+)\s*>\s*\(/u.exec(rhs);
      const mId = /^(?:this\.)?([\w]+)$/u.exec(rhs);
      if (mNew) hints.push({ kind: 'new', text: mNew[1] });
      else if (mGen) hints.push({ kind: 'generic', text: mGen[1] });
      else if (mId) {
        const local = new RegExp(`(?:var|[\\w.<>]+)\\s+${escapeRe(mId[1])}\\s*=\\s*new\\s+([\\w.]+)`, 'u').exec(body);
        if (local) hints.push({ kind: 'new', text: local[1] });
        else hints.push({ kind: 'ident', text: mId[1] });
      }
    }
  }

  protected memberDecl(i0: number, to: number, owner: CsType, mods: Set<string>, attrs: CsAttribute[], doc: string): number {
    const t = this.toks;
    const hs = i0;
    if (isP(t[hs], '~')) return this.skipStatement(hs, to);
    let j = hs;
    let angle = 0;
    let end = '';
    let isOp = false;
    let idxParams: CsParam[] | null = null;
    for (; j < to; j++) {
      const x = t[j];
      if (x.k === K_ID) {
        if (x.t === 'operator') {
          isOp = true;
          while (j < to && !isP(t[j], '(')) j++;
          end = '(';
          break;
        }
        continue;
      }
      if (x.k !== K_PUNCT) continue;
      const c = x.t;
      if (c === '<') angle++;
      else if (c === '>') angle = Math.max(0, angle - 1);
      else if (c === '(') {
        if (angle > 0 || j === hs) {
          j = this.close(j);
          continue;
        }
        end = '(';
        break;
      } else if (c === '[') {
        if (angle === 0 && isId(t[j - 1], 'this')) {
          const cl = this.close(j);
          idxParams = this.params(j + 1, cl);
          j = cl + 1;
          end = t[j]?.t ?? '';
          break;
        }
        j = this.close(j);
      } else if (angle === 0 && (c === '{' || c === '=>' || c === '=' || c === ';' || c === ',')) {
        end = c;
        break;
      } else if (c === '}') return j;
    }
    if (!end) return to;
    const hasEvent = isId(t[hs], 'event');
    const typeFrom = hasEvent ? hs + 1 : hs;

    if (end === '(') {
      const open = j;
      const cl = this.close(open);
      let k = cl + 1;
      while (k < to && !isP(t[k], '{') && !isP(t[k], '=>') && !isP(t[k], ';')) k = isP(t[k], '(') || isP(t[k], '[') ? this.close(k) + 1 : k + 1;
      let bodyOpen = -1;
      let bodyClose = -1;
      if (isP(t[k], '{')) {
        bodyOpen = k;
        bodyClose = this.close(k);
        k = bodyClose + 1;
      } else if (isP(t[k], '=>')) {
        bodyOpen = k;
        k = this.skipExpr(k + 1, to);
        bodyClose = k - 1;
      } else k++;
      if (isOp) return k;
      let ni = open - 1;
      if (isP(t[ni], '>')) {
        let d = 0;
        for (; ni > hs; ni--) {
          if (isP(t[ni], '>')) d++;
          else if (isP(t[ni], '<') && --d === 0) break;
        }
        ni--;
      }
      const nameTok = t[ni];
      if (!nameTok || nameTok.k !== K_ID || isP(t[ni - 1], '.')) return k;
      const isCtor = ni === typeFrom && nameTok.t === owner.name;
      const m = this.mk(owner, isCtor ? 'ctor' : 'method', nameTok.t, isCtor ? '' : this.text(typeFrom, ni), nameTok, mods, attrs, doc);
      m.params = this.params(open + 1, cl);
      if (bodyOpen >= 0 && bodyClose > bodyOpen) this.scanDataContext(bodyOpen, bodyClose, owner);
      return k;
    }

    if (end === '{' || end === '=>') {
      const open = j;
      const nameIdx = idxParams ? j - 1 : open - 1;
      const nameTok = idxParams ? t[hs + (this.indexOfThis(hs, open))] : t[nameIdx];
      const typeTo = idxParams ? this.indexOfThis(hs, open) + hs : nameIdx;
      if (!nameTok || nameTok.k !== K_ID || (!idxParams && isP(t[nameIdx - 1], '.')) || typeTo <= typeFrom) return end === '{' ? this.close(open) + 1 : this.skipExpr(open, to);
      const kind: MemberKind = hasEvent ? 'event' : idxParams ? 'indexer' : 'property';
      const m = this.mk(owner, kind, idxParams ? 'this[]' : nameTok.t, this.text(typeFrom, typeTo), nameTok, mods, attrs, doc);
      if (idxParams) m.params = idxParams;
      if (end === '=>') {
        m.canWrite = false;
        return this.skipExpr(open + 1, to);
      }
      const cl = this.close(open);
      const a = this.accessors(open, cl);
      m.canRead = a.get || owner.kind === 'interface' ? a.get : false;
      m.canWrite = (a.set || a.init) && a.setAccess !== 'private';
      m.initOnly = a.init && !a.set;
      let k = cl + 1;
      if (isP(t[k], '=')) k = this.skipExpr(k + 1, to);
      return k;
    }

    // field(s) / event field / const
    let k = j;
    let nameIdx = j - 1;
    const fieldType = nameIdx > typeFrom ? this.text(typeFrom, nameIdx) : '';
    for (;;) {
      const nameTok = t[nameIdx];
      let initFrom = -1;
      if (isP(t[k], '=')) {
        initFrom = k + 1;
        k++;
        for (; k < to; k++) {
          const x = t[k];
          if (x.k !== K_PUNCT) continue;
          if (x.t === ';') break;
          if (x.t === '(' || x.t === '[' || x.t === '{') k = this.close(k);
          else if (x.t === ',' && t[k + 1]?.k === K_ID && ['=', ',', ';'].includes(t[k + 2]?.t ?? '')) break;
        }
      }
      if (nameTok && nameTok.k === K_ID && fieldType) {
        const type = fieldType;
        const m = this.mk(owner, hasEvent ? 'event' : 'field', nameTok.t, type, nameTok, mods, attrs, doc);
        if (initFrom >= 0 && /^(DependencyProperty|DependencyPropertyKey|RoutedEvent)\b/.test(type)) this.dependency(owner, m, this.src.slice(t[initFrom].s, t[Math.min(k, t.length - 1)].s));
      }
      if (isP(t[k], ',')) {
        nameIdx = k + 1;
        k += 2;
        continue;
      }
      return k + 1;
    }
  }

  protected indexOfThis(hs: number, open: number): number {
    for (let q = hs; q < open; q++) if (isId(this.toks[q], 'this')) return q - hs;
    return 0;
  }

  protected dependency(owner: CsType, field: CsMember, init: string): void {
    const re = RE_RE.exec(init);
    if (re) {
      const m = this.mk(owner, 'event', re[1] ?? re[2], 'RoutedEventHandler', this.nameTokOf(field), new Set(['public']), [], field.doc);
      m.source = 'dependency';
      return;
    }
    const dp = DP_RE.exec(init);
    if (!dp) return;
    const m = this.mk(owner, 'property', dp[2] ?? dp[3], dp[4], this.nameTokOf(field), new Set(['public']), [], field.doc);
    m.source = 'dependency';
    // a read-only registration (`RegisterReadOnly`, `RegisterAttachedReadOnly`) cannot be set from XAML
    m.canWrite = !/Register(?:Attached)?ReadOnly\s*\(/.test(init);
    m.attached = !!dp[1];
    m.isStatic = !!dp[1];
  }

  protected nameTokOf(m: CsMember): Tok {
    return { k: K_ID, s: m.nameStart, e: m.nameEnd, t: m.name };
  }
}
