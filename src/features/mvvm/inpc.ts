import type { CsType } from '@/features/xaml/project/csindex/types';
import { addBase, addUsings, appendToBody, declaredMembers, hasAttr, matchFwd, memberIndent, partialEdits, type Parsed, type Span } from './model';
import { fmt, indentOfLine, lowerFirst, wholeLines, type Edit } from './text';

export interface Env {
  p: Parsed;
  type: CsType;
  spans: Span[];
  /** Member declaration containing the caret (properties/fields: whole span; methods: header only). */
  at: Span | undefined;
  sel: { start: number; end: number };
  canExecute: boolean;
}
export interface Computed { edits: Edit[]; summary: string[]; needsPackage?: boolean; newFile?: { path: string; text: string } }
export type Plan = Computed | { error: string } | null;

export const isClass = (t: CsType): boolean => t.kind === 'class';
const KNOWN_BASE = /(?:^|\.)(?:ObservableObject|ObservableRecipient|ObservableValidator|ViewModelBase|BindableBase|NotifyPropertyChanged\w*|PropertyChangedBase|ReactiveObject|Screen|Conductor\b.*)$/;

/** True when the type already gets the INPC plumbing from a base class or a generator attribute. */
export const providesInpc = (t: CsType): boolean => t.bases.some((b) => KNOWN_BASE.test(b.replace(/<.*$/, ''))) || hasAttr(t.attrs, 'ObservableObject', 'INotifyPropertyChanged');
export const hasSetProperty = (t: CsType): boolean => providesInpc(t) || declaredMembers(t).some((m) => m.kind === 'method' && m.name === 'SetProperty');

export interface PropShape {
  span: Span; name: string; type: string; kind: 'auto' | 'full';
  hasSetter: boolean; initOnly: boolean; getMod: string; setMod: string;
  field?: string; fieldSpan?: Span; extras: string[]; initializer?: string; trivial: boolean;
}

const MOD = '(?:public|private|protected|internal|protected internal|private protected)';
const AUTO = new RegExp(`^\\s*\\{\\s*(?:(${MOD})\\s+)?get\\s*;\\s*(?:(?:(${MOD})\\s+)?(set|init)\\s*;\\s*)?\\}\\s*(?:=\\s*([\\s\\S]*?)\\s*;)?\\s*$`);
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim().replace(/ ?([(){};,=!<>]) ?/g, '$1');
const CALLS = '((?:(?:OnPropertyChanged|RaisePropertyChanged|NotifyPropertyChanged)\\((?:nameof\\(\\w+\\)|"\\w+")?\\);)+)';
const SETTERS = [
  new RegExp('^\\{?SetProperty\\(ref (\\w+),value(?:,[^)]*)?\\);?\\}?$'),
  new RegExp(`^\\{if\\(SetProperty\\(ref (\\w+),value(?:,[^)]*)?\\)\\)\\{${CALLS}\\}\\}$`),
  new RegExp(`^\\{if\\((\\w+)!=value\\)\\{\\1=value;${CALLS}\\}\\}$`),
  new RegExp(`^\\{if\\((\\w+)==value\\)return;\\1=value;${CALLS}\\}$`),
  new RegExp(`^\\{(\\w+)=value;${CALLS}\\}$`),
];

/** Names raised by the CALLS group; `null` when the property itself is not notified (and SetProperty does not do it). */
function notified(calls: string | undefined, self: string, selfImplied: boolean): string[] | null {
  const names = [...(calls ?? '').matchAll(/(?:OnPropertyChanged|RaisePropertyChanged|NotifyPropertyChanged)\((?:nameof\((\w+)\)|"(\w+)")?\);/g)].map((m) => m[1] ?? m[2] ?? '');
  if (!selfImplied && !names.some((n) => n === '' || n === self)) return null;
  return [...new Set(names.filter((n) => n !== '' && n !== self))];
}

/** Classifies the property under the caret. `null` when it is not a plain instance property with a body we understand. */
export function analyzeProperty(env: Env, sp: Span | undefined = env.at): PropShape | null {
  if (!sp || sp.member.kind !== 'property' || sp.member.isStatic || sp.member.isAbstract) return null;
  const { p, spans } = env;
  const t = p.ctx.text;
  const m = sp.member;
  const rest = t.slice(m.nameEnd, sp.end);
  const base = { span: sp, name: m.name, type: m.type.trim(), extras: [] as string[] };
  const a = AUTO.exec(rest);
  if (a) return { ...base, kind: 'auto', hasSetter: a[3] === 'set', initOnly: a[3] === 'init', getMod: a[1] ?? '', setMod: a[2] ?? '', initializer: a[4], trivial: true };
  const open = p.masked.indexOf('{', m.nameEnd);
  if (open < 0 || open >= sp.end || p.masked.slice(m.nameEnd, open).includes('=>')) return null;
  const close = matchFwd(p.masked, open);
  if (close < 0) return null;
  const inner = t.slice(open + 1, close);
  const mInner = p.masked.slice(open + 1, close);
  const g = /\bget\s*(?:=>\s*(\w+)\s*;|\{\s*return\s+(\w+)\s*;\s*\})/.exec(inner);
  const sIdx = mInner.search(/\bset\b/);
  if (!g || sIdx < 0 || /\b(?:private|protected|internal)\s+(?:get|set)\b/.test(mInner)) return { ...base, kind: 'full', hasSetter: sIdx >= 0, initOnly: false, getMod: '', setMod: '', trivial: false };
  let k = sIdx + 3;
  while (/\s/.test(mInner[k] ?? '')) k++;
  let body: string;
  if (mInner.startsWith('=>', k)) body = inner.slice(k, mInner.indexOf(';', k) + 1);
  else if (mInner[k] === '{') { const c = matchFwd(mInner, k); body = c < 0 ? '' : inner.slice(k, c + 1); } else body = '';
  const nb = norm(body.startsWith('=>') ? body.slice(2) : body);
  const field = g[1] ?? g[2];
  let extras: string[] | null = null;
  let sf: string | undefined;
  for (const re of SETTERS) {
    const r = re.exec(nb);
    if (r) { sf = r[1]; extras = notified(r[2], m.name, re === SETTERS[0] || re === SETTERS[1]); break; }
  }
  const fieldSpan = spans.find((s) => s.member.kind === 'field' && s.member.name === field);
  const fi = fieldSpan ? /^\s*=\s*([\s\S]*?)\s*;$/.exec(t.slice(fieldSpan.member.nameEnd, fieldSpan.end)) : null;
  const sameType = !!fieldSpan && fieldSpan.member.type.replace(/\s+/g, '') === m.type.replace(/\s+/g, '');
  const trivial = !!sf && sf === field && extras !== null && sameType && fieldSpan?.member.access === 'private';
  return { ...base, kind: 'full', hasSetter: true, initOnly: false, getMod: '', setMod: '', field, fieldSpan, extras: extras ?? [], initializer: fi?.[1], trivial };
}

// ---- INotifyPropertyChanged plumbing ------------------------------------------------------------------------------------------

export interface InpcNeeds { iface: boolean; event: boolean; onChanged: boolean; setProperty: boolean }
export function inpcNeeds(type: CsType, wantSet: boolean): InpcNeeds | null {
  if (providesInpc(type)) return null;
  const has = (kind: string, name: string): boolean => declaredMembers(type).some((m) => m.kind === kind && m.name === name);
  const iface = !type.bases.some((b) => /(?:^|\.)INotifyPropertyChanged$/.test(b));
  const n = { iface, event: !has('event', 'PropertyChanged'), onChanged: !has('method', 'OnPropertyChanged'), setProperty: wantSet && !has('method', 'SetProperty') };
  return n.iface || n.event || n.onChanged || n.setProperty ? n : null;
}

export function inpcEdits(env: Env, needs: InpcNeeds): Computed {
  const { p, type } = env;
  const q = p.ctx.nullable ? '?' : '';
  const vis = type.isSealed ? 'private' : 'protected';
  const parts: string[] = [];
  const summary: string[] = [];
  const edits: Edit[] = [];
  if (needs.iface) { edits.push(addBase(p, type, 'INotifyPropertyChanged')); summary.push('Add interface INotifyPropertyChanged'); }
  if (needs.event) { parts.push(`public event PropertyChangedEventHandler${q} PropertyChanged;`); summary.push('Add event PropertyChanged'); }
  if (needs.onChanged) {
    parts.push(`${vis}${type.isSealed ? '' : ' virtual'} void OnPropertyChanged([CallerMemberName] string${q} propertyName = null)\n{\n\tPropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));\n}`);
    summary.push('Add OnPropertyChanged([CallerMemberName])');
  }
  if (needs.setProperty) {
    parts.push(`${vis} bool SetProperty<T>(ref T field, T value, [CallerMemberName] string${q} propertyName = null)\n{\n\tif (EqualityComparer<T>.Default.Equals(field, value))\n\t{\n\t\treturn false;\n\t}\n\n\tfield = value;\n\tOnPropertyChanged(propertyName);\n\treturn true;\n}`);
    summary.push('Add SetProperty<T>(ref T field, T value, …)');
  }
  if (parts.length) edits.push(appendToBody(p, type, fmt(parts.join('\n\n'), p.ctx, memberIndent(p, type))));
  const ns = ['System.ComponentModel', ...(needs.onChanged || needs.setProperty ? ['System.Runtime.CompilerServices'] : []), ...(needs.setProperty ? ['System.Collections.Generic'] : [])];
  edits.push(...addUsings(p, ns));
  return { edits, summary };
}

export function planImplement(env: Env): Plan {
  if (!isClass(env.type)) return null;
  const needs = inpcNeeds(env.type, true);
  return needs ? inpcEdits(env, needs) : null;
}

const joinLines = (lines: string[], eol: string, indent: string): string => lines.map((l, i) => (i === 0 ? l : indent + l)).join(eol);

export function planConvertProperty(env: Env): Plan {
  const sh = analyzeProperty(env);
  if (!sh || sh.kind !== 'auto' || !sh.hasSetter || !isClass(env.type)) return null;
  const f = `_${lowerFirst(sh.name)}`;
  if (declaredMembers(env.type).some((m) => m.name === f)) return null;
  const { p } = env;
  const t = p.ctx.text;
  const indent = indentOfLine(t, sh.span.start);
  const lead = t.slice(sh.span.start, sh.span.leadEnd);
  const header = t.slice(sh.span.leadEnd, sh.span.member.nameStart);
  const body = `{\n\t${sh.getMod ? `${sh.getMod} ` : ''}get => ${f};\n\t${sh.setMod ? `${sh.setMod} ` : ''}set => SetProperty(ref ${f}, value);\n}`;
  const field = `private ${sh.type} ${f}${sh.initializer ? ` = ${sh.initializer}` : ''};`;
  const text = `${field}${p.ctx.eol}${p.ctx.eol}${indent}${lead}${header}${sh.name}${p.ctx.eol}${fmt(body, p.ctx, indent)}`;
  const infra = inpcNeeds(env.type, true);
  const extra = infra ? inpcEdits(env, infra) : { edits: [], summary: [] };
  return { edits: [{ start: sh.span.start, end: sh.span.end, text }, ...extra.edits], summary: [`Convert ${sh.name} to a property with backing field ${f} and SetProperty`, ...extra.summary] };
}

export function planToAuto(env: Env): Plan {
  const sh = analyzeProperty(env);
  if (!sh || sh.kind !== 'full' || !sh.trivial || sh.extras.length || !sh.field || !sh.fieldSpan) return null;
  const { p, type } = env;
  const t = p.ctx.text;
  const re = new RegExp(`(?<![\\w@])${sh.field}(?![\\w])`, 'g');
  const outside = [...p.masked.slice(type.bodyStart, type.bodyEnd).matchAll(re)].map((m) => type.bodyStart + (m.index ?? 0))
    .filter((o) => !(o >= sh.span.start && o < sh.span.end) && !(o >= sh.fieldSpan!.start && o < sh.fieldSpan!.end));
  if (outside.length) return null;
  const lead = t.slice(sh.span.start, sh.span.leadEnd);
  const header = t.slice(sh.span.leadEnd, sh.span.member.nameStart);
  const text = `${lead}${header}${sh.name} { get; set; }${sh.initializer ? ` = ${sh.initializer};` : ''}`;
  const fr = wholeLines(t, sh.fieldSpan.start, sh.fieldSpan.end);
  return { edits: [{ start: sh.span.start, end: sh.span.end, text }, { start: fr.start, end: fr.end, text: '' }], summary: [`Convert ${sh.name} to an auto-property and remove field ${sh.field}`] };
}
