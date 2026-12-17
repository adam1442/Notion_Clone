import { findAttribute } from '../../parser/queries';
import type { Range } from '../../parser/types';
import { argText, extName, namedParam } from '../core/dataContext';
import { forEachMarkup } from '../core/markupWalk';
import type { ProjEnv } from '../core/project';
import { elementXType } from '../core/xtypes';
import { K_ID, K_LIT, tokenize } from '../csindex/tokenizer';
import type { TypeInfo } from '../csindex/types';
import { nameAttr, parseTypeRef, xAttr } from '../xutil';
import { eventOfAttribute } from './completeEvents';
import { definitions, type Loc, type Sym } from './navigation';
import { resolveXType } from '../core/xtypes';

export interface CsTextSource {
  csPaths(): string[];
  read(path: string): Promise<string | undefined>;
}

export interface RenameItem {
  path: string;
  start: number;
  end: number;
  oldText: string;
  newText: string;
  kind: 'xaml' | 'cs-decl' | 'cs-identifier' | 'cs-string';
  line: number;
  preview: string;
  checked: boolean;
}

export interface RenamePlan {
  items: RenameItem[];
  title: string;
}

const NAME_ATTRS = new Set(['TargetName', 'SourceName', 'Storyboard.TargetName', 'ElementName']);

/** Same project, other file: reuse the live environment for the open document, a parsed copy for the rest. */
export function fileEnv(env: ProjEnv, path: string): ProjEnv | undefined {
  if (path === env.path) return env;
  const doc = env.p.xamlDoc(path);
  return doc ? { ...env, path, doc } : undefined;
}

const R = (path: string, r: Range): Loc => ({ path, start: r.start, end: r.end });

function nameOccurrences(env: ProjEnv, name: string): Loc[] {
  const out: Loc[] = [];
  for (const el of env.doc.elements) {
    if (el.isPropertyElement) continue;
    const d = nameAttr(el);
    if (d && d.value === name) out.push(R(env.path, d.valueRange));
    for (const a of el.attributes) if (NAME_ATTRS.has(a.name.full) && a.value === name) out.push(R(env.path, a.valueRange));
  }
  forEachMarkup(env.doc, (r) => {
    const n = extName(r.ext);
    const arg = n === 'Binding' ? namedParam(r.ext, 'ElementName')?.value : n === 'Reference' ? r.ext.positional[0] : undefined;
    if (arg && !arg.nested && argText(env, arg).text === name) out.push(R(env.path, argText(env, arg).range));
  });
  return out;
}

function keyOccurrences(env: ProjEnv, key: string): Loc[] {
  const out: Loc[] = [];
  const live = env.p.res.scanLive(env.path, env.doc);
  for (const d of live.dicts) for (const e of d.entries) if (!e.implicit && e.key === key) out.push({ path: env.path, start: e.keyStart, end: e.keyEnd });
  forEachMarkup(env.doc, (r) => {
    const n = extName(r.ext);
    if (n !== 'StaticResource' && n !== 'DynamicResource') return;
    const arg = r.ext.positional[0] ?? namedParam(r.ext, 'ResourceKey')?.value;
    if (arg && !arg.nested && argText(env, arg).text === key) out.push(R(env.path, argText(env, arg).range));
  });
  return out;
}

function handlerOccurrences(env: ProjEnv, name: string): Loc[] {
  const out: Loc[] = [];
  for (const el of env.doc.elements) for (const a of el.attributes) if (a.value === name && !a.isNamespaceDecl && eventOfAttribute(env, el, a.name.full)) out.push(R(env.path, a.valueRange));
  return out;
}

function typeOccurrences(env: ProjEnv, info: TypeInfo): Loc[] {
  const out: Loc[] = [];
  for (const el of env.doc.elements) {
    const x = elementXType(env, el);
    if (x?.kind === 'cs' && x.info.fullName === info.fullName && el.name.prefix) {
      const len = el.isPropertyElement ? el.ownerName.length : el.name.local.length;
      out.push({ path: env.path, start: el.name.localRange.start, end: el.name.localRange.start + len });
      if (el.endTagName && !el.isPropertyElement) out.push(R(env.path, el.endTagName.localRange));
    }
    for (const a of el.attributes) {
      if (a.name.full === 'x:Class' && a.value === info.fullName) out.push(R(env.path, a.valueRange));
      if ((a.name.full === 'DataType' || a.name.full === 'TargetType') && !a.raw.startsWith('{')) {
        const r = parseTypeRef(a.value);
        const t = r ? resolveXType(env, el, r.prefix, r.name) : undefined;
        if (t?.kind === 'cs' && t.info.fullName === info.fullName && r) out.push({ path: env.path, start: a.valueRange.end - r.name.length, end: a.valueRange.end });
      }
    }
  }
  return out;
}

/** Occurrences of a symbol across the project's XAML (declarations first). */
export function xamlOccurrences(env: ProjEnv, sym: Sym): Loc[] {
  const files = sym.kind === 'name' || sym.kind === 'handler' ? [env.path] : env.p.xamlPaths();
  const out: Loc[] = [];
  for (const f of files) {
    const e = fileEnv(env, f);
    if (!e) continue;
    if (sym.kind === 'name') out.push(...nameOccurrences(e, sym.name));
    else if (sym.kind === 'resource') out.push(...keyOccurrences(e, sym.key));
    else if (sym.kind === 'handler') out.push(...handlerOccurrences(e, sym.name));
    else if (sym.kind === 'type') out.push(...typeOccurrences(e, sym.info));
    else if (sym.kind === 'class' && sym.info) out.push(...typeOccurrences(e, sym.info));
  }
  return out;
}

export function findReferences(env: ProjEnv, sym: Sym, includeDecl: boolean): Loc[] {
  const out = xamlOccurrences(env, sym);
  if (includeDecl && (sym.kind === 'type' || sym.kind === 'class' || sym.kind === 'handler' || sym.kind === 'member')) out.push(...definitions(env, sym));
  return out;
}

/**
 * Identifier uses of an x:Name in the partial-class files of the document's x:Class (token match, whole word — best effort: a local
 * variable that happens to share the name is reported too). Powers Find References from XAML into the code-behind.
 */
export async function codeBehindOccurrences(env: ProjEnv, name: string, src: CsTextSource): Promise<Loc[]> {
  const cls = env.p.classOf(env.doc);
  const out: Loc[] = [];
  if (!cls) return out;
  for (const f of new Set(cls.parts.map((p) => p.file))) {
    const text = await src.read(f);
    if (!text || !text.includes(name)) continue;
    for (const t of tokenize(text)) if (t.k === K_ID && t.t === name) out.push({ path: f, start: t.s, end: t.e });
  }
  return out;
}

function lineInfo(text: string, start: number): { line: number; preview: string } {
  let line = 1;
  for (let i = text.indexOf('\n'); i >= 0 && i < start; i = text.indexOf('\n', i + 1)) line++;
  const a = text.lastIndexOf('\n', start - 1) + 1;
  let b = text.indexOf('\n', start);
  if (b < 0) b = text.length;
  const p = text.slice(a, b).trim();
  return { line, preview: p.length > 160 ? `${p.slice(0, 157)}…` : p };
}

const RESOURCE_API = /(?:Find|TryFind)Resource|Resources\s*\[|\.Resources\b/;

export const renameable = (sym: Sym): boolean => sym.kind === 'name' || sym.kind === 'handler' || (sym.kind === 'resource' && !sym.key.startsWith('{'));

/** Everything a rename would touch: XAML references, C# declarations/identifiers, and (flagged) string literals in C#. */
export async function planRename(env: ProjEnv, sym: Sym, newName: string, src: CsTextSource): Promise<RenamePlan> {
  const items: RenameItem[] = [];
  const oldName = sym.kind === 'name' ? sym.name : sym.kind === 'handler' ? sym.name : sym.kind === 'resource' ? sym.key : '';
  if (!oldName) return { items, title: 'Rename' };
  for (const l of xamlOccurrences(env, sym)) {
    const text = env.p.xamlText(l.path) ?? (l.path === env.path ? env.doc.text : '');
    const li = lineInfo(text, l.start);
    items.push({ path: l.path, start: l.start, end: l.end, oldText: oldName, newText: newName, kind: 'xaml', ...li, checked: true });
  }
  const cls = sym.kind === 'resource' ? undefined : env.p.classOf(env.doc);
  const csFiles = new Set<string>();
  if (cls) for (const p of cls.parts) csFiles.add(p.file);
  const declStarts = new Set<number>();
  if (sym.kind === 'handler' && cls) {
    for (const mi of env.p.q.membersOf(cls, { inherited: false, kinds: ['method'] })) {
      if (mi.member.name === oldName) declStarts.add(mi.member.nameStart);
    }
  }
  if (sym.kind === 'resource') for (const f of src.csPaths()) csFiles.add(f);
  let n = 0;
  for (const f of csFiles) {
    if (++n % 8 === 0) await new Promise<void>((r) => setTimeout(r, 0));
    const text = await src.read(f);
    if (!text || !text.includes(oldName)) continue;
    for (const t of tokenize(text)) {
      if (sym.kind === 'resource') {
        if (t.k === K_LIT && text.slice(t.s, t.e).replace(/^@/, '') === `"${oldName}"`) {
          const li = lineInfo(text, t.s);
          items.push({ path: f, start: t.s + (text[t.s] === '@' ? 2 : 1), end: t.e - 1, oldText: oldName, newText: newName, kind: 'cs-string', ...li, checked: RESOURCE_API.test(li.preview) });
        }
      } else if (t.k === K_ID && t.t === oldName) {
        const li = lineInfo(text, t.s);
        const isDecl = declStarts.has(t.s);
        if (sym.kind === 'name' && isDecl) continue;
        items.push({ path: f, start: t.s, end: t.e, oldText: oldName, newText: newName, kind: isDecl ? 'cs-decl' : 'cs-identifier', ...li, checked: true });
      }
    }
  }
  const title = sym.kind === 'name' ? `Rename x:Name '${oldName}'` : sym.kind === 'handler' ? `Rename event handler '${oldName}'` : `Rename resource key '${oldName}'`;
  return { items, title };
}

export function validateName(sym: Sym, name: string): string | null {
  if (!name.trim()) return 'The name cannot be empty.';
  if (sym.kind === 'resource') return /[{}"]/.test(name) ? 'A resource key cannot contain braces or quotes.' : null;
  return /^[\p{L}_][\p{L}\p{Nd}_\u200c]*$/u.test(name) ? null : 'Not a valid identifier.';
}

export { findAttribute, xAttr };
