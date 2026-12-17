import type { CsMember } from '../csindex/types';
import type { ProjEnv } from './project';
import type { BType } from './xtypes';

export interface PathSeg {
  name: string;
  start: number;
  end: number;
  index: boolean;
}

export interface MemberEntry {
  name: string;
  /** Type text as written (`ObservableCollection<Customer>`, `IRelayCommand`). */
  type: string;
  kind: 'property' | 'field' | 'method' | 'event';
  generated: boolean;
  isCommand: boolean;
  access: string;
  declaring: string;
  doc: string;
  member?: CsMember;
}

export function parsePath(text: string, base: number): { segs: PathSeg[]; opaque: boolean } {
  const segs: PathSeg[] = [];
  const n = text.length;
  let i = 0;
  if (text.trim().startsWith('(')) return { segs, opaque: true };
  while (i < n) {
    const c = text[i];
    if (c === '.' || c === ' ') {
      i++;
      continue;
    }
    if (c === '/' || c === '(') return { segs, opaque: true };
    if (c === '[') {
      const close = text.indexOf(']', i);
      i = close < 0 ? n : close + 1;
      if (segs.length) segs[segs.length - 1].index = true;
      continue;
    }
    let j = i;
    while (j < n && !'.[/( '.includes(text[j])) j++;
    segs.push({ name: text.slice(i, j), start: base + i, end: base + j, index: false });
    i = j;
  }
  return { segs, opaque: false };
}

const isCommandType = (t: string): boolean => /(?:^|\.)(?:I?(?:Async)?RelayCommand|ICommand|DelegateCommand|[A-Za-z]*Command)(?:<.*>)?$/.test(t.trim());

/** Bindable members of a binding source type. `open` = a missing member proves nothing. */
export function listMembers(env: ProjEnv, bt: BType): { entries: MemberEntry[]; open: boolean } {
  if (bt.kind === 'cat') {
    const entries: MemberEntry[] = [];
    for (const [name, ref] of env.cat.props(bt.type)) entries.push({ name, type: ref.def.type, kind: 'property', generated: false, isCommand: ref.def.type === 'ICommand', access: 'public', declaring: ref.owner.name, doc: ref.def.doc ?? '' });
    return { entries, open: true };
  }
  const q = env.p.q;
  const ty = bt.ty;
  if (ty.info) {
    const res = q.membersOfAll(ty.info);
    const entries: MemberEntry[] = [];
    const seen = new Set<string>();
    for (const mi of res.members) {
      const m = mi.member;
      if (m.isStatic || m.kind === 'ctor' || m.kind === 'indexer' || m.kind === 'enumMember' || seen.has(m.name)) continue;
      if (m.kind !== 'property' && m.kind !== 'field' && m.kind !== 'method' && m.kind !== 'event') continue;
      seen.add(m.name);
      entries.push({ name: m.name, type: m.type, kind: m.kind, generated: m.source === 'generated', isCommand: isCommandType(m.type), access: m.access, declaring: mi.declaringName, doc: m.doc, member: m });
    }
    return { entries, open: res.open };
  }
  if (ty.builtin) {
    return {
      entries: ty.builtin.members.map(([name, type]) => ({ name, type, kind: 'property' as const, generated: false, isCommand: false, access: 'public', declaring: ty.builtin?.name ?? '', doc: '' })),
      open: !ty.builtin.closed,
    };
  }
  return { entries: [], open: true };
}

/** Type a member leads to (undefined = unknown, the walk then stops without complaining). */
export function memberBType(env: ProjEnv, bt: BType, entry: MemberEntry): BType | undefined {
  const q = env.p.q;
  if (bt.kind === 'cat') {
    const t = entry.type.replace(/\[\]$/, '');
    const ct = env.cat.findType(t);
    if (ct && !entry.type.endsWith('[]')) return { kind: 'cat', type: ct };
    const ty = q.resolveTypeText(entry.type.endsWith('[]') ? `${t}[]` : t, { file: '', ns: '' });
    return ty.info || ty.builtin ? { kind: 'cs', ty } : undefined;
  }
  const ctx = entry.member ? { file: entry.member.owner.file, ns: entry.member.owner.ns, typeFull: entry.member.owner.fullName } : bt.ty.ctx;
  const ty = q.resolveTypeText(entry.type, ctx);
  return ty.info || ty.builtin ? { kind: 'cs', ty } : undefined;
}

export function elementBType(env: ProjEnv, bt: BType): BType | undefined {
  if (bt.kind === 'cat') return undefined;
  const e = env.p.q.elementTypeOf(bt.ty);
  return e && (e.info || e.builtin) ? { kind: 'cs', ty: e } : undefined;
}

export interface PathStep {
  seg: PathSeg;
  entry?: MemberEntry;
  ok: boolean;
}

export interface PathWalk {
  steps: PathStep[];
  /** Index of the first segment that is conclusively missing (-1 = none). */
  failedAt: number;
  /** Some type on the chain was unknown/open before the walk finished. */
  open: boolean;
  end?: BType;
}

export function walkPath(env: ProjEnv, start: BType | undefined, segs: PathSeg[]): PathWalk {
  const steps: PathStep[] = [];
  let cur = start;
  let open = !start;
  for (let k = 0; k < segs.length; k++) {
    if (!cur) {
      open = true;
      break;
    }
    const seg = segs[k];
    const lm = listMembers(env, cur);
    const entry = lm.entries.find((e) => e.name === seg.name);
    if (!entry) {
      steps.push({ seg, ok: false });
      if (lm.open) return { steps, failedAt: -1, open: true };
      return { steps, failedAt: k, open: false };
    }
    steps.push({ seg, entry, ok: true });
    let next = memberBType(env, cur, entry);
    if (seg.index) next = next ? elementBType(env, next) : undefined;
    cur = next;
  }
  return { steps, failedAt: -1, open: open || !cur, end: cur };
}

export function btLabel(bt: BType): string {
  return bt.kind === 'cat' ? bt.type.name : bt.ty.info?.name ?? bt.ty.name;
}
