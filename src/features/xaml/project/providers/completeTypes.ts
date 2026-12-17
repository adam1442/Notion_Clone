import { namespaceScope } from '../../parser/queries';
import type { Range } from '../../parser/types';
import type { CompletionContributor, ContributorInput } from '../../service/contributors';
import type { CompletionEntry } from '../../service/types';
import { basename } from '@/platform/path';
import type { ProjEnv } from '../core/project';
import { elementXType } from '../core/xtypes';
import type { TypeInfo } from '../csindex/types';
import { rootOf, suggestPrefix } from '../xutil';
import { envFor } from './envRegistry';

const UI_BASES = ['Window', 'UserControl', 'Page', 'Control', 'FrameworkElement', 'Panel', 'ContentControl', 'Border', 'Decorator', 'ItemsControl', 'Shape', 'Canvas', 'Grid', 'StackPanel', 'Button'];
const NON_UI = ['ObservableObject', 'ObservableRecipient', 'ViewModelBase', 'BindableBase', 'ReactiveObject', 'INotifyPropertyChanged'];

export const assemblyForNs = (env: ProjEnv, ns: string): string => {
  const t = env.p.q.typesInNamespace(ns)[0];
  if (t) {
    const file = t.primary.file.replace(/\\/g, '/').toLowerCase();
    for (const r of env.p.roots) if (file.startsWith(r.root.replace(/\\/g, '/').toLowerCase())) return r.assembly;
  }
  return env.p.info.assembly;
};

export const xmlnsValueFor = (env: ProjEnv, ns: string): string => {
  const asm = assemblyForNs(env, ns);
  return asm === env.p.info.assembly ? `clr-namespace:${ns}` : `clr-namespace:${ns};assembly=${asm}`;
};

/** Edit that adds `xmlns:prefix="…"` right after the last xmlns declaration of the root (or after the root name). */
export function xmlnsEdit(env: ProjEnv, prefix: string, value: string): { range: Range; text: string } | undefined {
  const root = env.doc.root;
  if (!root) return undefined;
  const decls = root.attributes.filter((a) => a.isNamespaceDecl);
  const anchor = decls[decls.length - 1] ?? root.attributes[root.attributes.length - 1];
  const at = anchor ? anchor.fullRange.end : root.name.range.end;
  let sep = ' ';
  if (anchor) {
    const lineStart = env.doc.text.lastIndexOf('\n', anchor.fullRange.start - 1) + 1;
    const between = env.doc.text.slice(lineStart, anchor.fullRange.start);
    if (/^[ \t]*$/.test(between) && lineStart > 0) sep = `${env.doc.text.includes('\r\n') ? '\r\n' : '\n'}${between}`;
  }
  return { range: { start: at, end: at }, text: `${sep}xmlns:${prefix}="${value}"` };
}

function isCandidate(t: TypeInfo): boolean {
  return (t.kind === 'class' || t.kind === 'record') && !t.isStatic && !t.isAbstract && t.generics.length === 0 && t.access !== 'private' && !t.parts.every((p) => p.parentFull !== '' && p.access === 'private');
}

function rank(env: ProjEnv, t: TypeInfo, inResources: boolean): string {
  const q = env.p.q;
  const ui = UI_BASES.some((b) => q.inheritsFrom(t, b));
  const vm = NON_UI.some((b) => q.inheritsFrom(t, b)) || /ViewModel$/.test(t.name);
  const conv = q.inheritsFrom(t, 'IValueConverter') || q.inheritsFrom(t, 'IMultiValueConverter');
  if (inResources) return conv ? '0' : ui ? '1' : vm ? '2' : '1';
  return ui ? '0' : conv ? '2' : vm ? '3' : '1';
}

const kindLabel = (t: TypeInfo): string => (t.kind === 'record' ? 'record' : 'class');

function typeEntry(env: ProjEnv, t: TypeInfo, label: string, range: Range, rk: string, extra: Partial<CompletionEntry> = {}): CompletionEntry {
  const file = basename(t.primary.file);
  return {
    label, kind: 'class', insertText: label, detail: `${kindLabel(t)} · ${t.ns || '(global)'}`, documentation: `${t.doc ? `${t.doc}\n\n` : ''}Defined in ${file}`,
    sortText: `1${rk}${t.name}`, filterText: label, range, commitCharacters: [' ', '>', '/'], ...extra,
  };
}

const xmlnsContributor: CompletionContributor = {
  id: 'wpf.xmlns',
  match: ({ ctx }) => ctx.kind === 'attributeValue' && ctx.attribute.isNamespaceDecl && !!ctx.attribute.nsPrefix,
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    if (!env || input.ctx.kind !== 'attributeValue') return [];
    const taken = new Set(Array.from(namespaceScope(rootOf(input.ctx.element)).keys()));
    const out: CompletionEntry[] = [];
    const range = input.ctx.range;
    for (const ns of env.p.q.allNamespaces()) {
      if (!env.p.q.typesInNamespace(ns).length) continue;
      const value = xmlnsValueFor(env, ns);
      const own = ns === env.p.info.rootNamespace || ns.startsWith(`${env.p.info.rootNamespace}.`);
      out.push({ label: value, kind: 'module', insertText: value, detail: `xmlns:${suggestPrefix(ns, taken)}`, documentation: `${env.p.q.typesInNamespace(ns).length} types`, sortText: `0${own ? '0' : '1'}${ns}`, range });
    }
    for (const u of env.p.q.xmlnsUris()) out.push({ label: u.uri, kind: 'module', insertText: u.uri, detail: u.prefix ? `xmlns:${u.prefix} (XmlnsDefinition)` : 'XmlnsDefinition', sortText: `00${u.uri}`, range });
    return out;
  },
};

const typesContributor: CompletionContributor = {
  id: 'wpf.types',
  match: ({ ctx }) => ctx.kind === 'element' && !!ctx.parent,
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    const ctx = input.ctx;
    if (!env || ctx.kind !== 'element' || !ctx.parent) return [];
    const parent = ctx.parent;
    const scope = namespaceScope(parent);
    const colon = ctx.prefix.indexOf(':');
    const typed = colon >= 0 ? ctx.prefix.slice(0, colon) : '';
    const inRes = parent.isPropertyElement ? parent.propName === 'Resources' : parent.name.local === 'ResourceDictionary';
    const out: CompletionEntry[] = [];
    const mappedNs = new Set<string>();
    for (const [prefix, uri] of scope) {
      const nss = prefix ? env.p.q.namespacesForUri(uri) : undefined;
      if (!nss) continue;
      for (const ns of nss) {
        mappedNs.add(ns);
        for (const t of env.p.q.typesInNamespace(ns)) if (isCandidate(t)) out.push(typeEntry(env, t, `${prefix}:${t.name}`, ctx.range, rank(env, t, inRes)));
      }
    }
    // Namespaces without a prefix: accepting the item declares one on the root element.
    const taken = new Set(Array.from(scope.keys()));
    for (const ns of env.p.q.allNamespaces()) {
      if (mappedNs.has(ns)) continue;
      const types = env.p.q.typesInNamespace(ns).filter(isCandidate);
      if (!types.length) continue;
      const prefix = typed && !scope.has(typed) ? typed : suggestPrefix(ns, taken);
      if (typed && scope.has(typed)) continue;
      const edit = xmlnsEdit(env, prefix, xmlnsValueFor(env, ns));
      for (const t of types) {
        const label = `${prefix}:${t.name}`;
        out.push(typeEntry(env, t, label, ctx.range, rank(env, t, inRes), {
          sortText: `2${rank(env, t, inRes)}${t.name}`, detail: `${kindLabel(t)} · ${t.ns} (adds xmlns:${prefix})`, additionalEdits: edit ? [edit] : undefined, filterText: `${t.name} ${label}`,
        }));
      }
      taken.add(prefix);
    }
    return out;
  },
};

function catalogOwner(env: ProjEnv, info: TypeInfo, depth = 0): string | undefined {
  if (depth > 8) return undefined;
  for (const b of info.bases) {
    const ty = env.p.q.resolveTypeText(b, env.p.q.ctxOf(info));
    if (ty.info) {
      const r = catalogOwner(env, ty.info, depth + 1);
      if (r) return r;
    } else if (env.cat.findType(ty.name)) return ty.name;
  }
  return undefined;
}

const attributesContributor: CompletionContributor = {
  id: 'wpf.attributes',
  match: ({ ctx }) => ctx.kind === 'attributeName',
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    const ctx = input.ctx;
    if (!env || ctx.kind !== 'attributeName' || ctx.prefix.includes(':')) return [];
    const x = elementXType(env, ctx.element);
    if (x?.kind !== 'cs') return [];
    const out: CompletionEntry[] = [];
    const snippet = input.catalog && !ctx.hasEquals;
    const add = (name: string, kind: CompletionEntry['kind'], detail: string, doc: string, rk: string, event: boolean): void => {
      if (ctx.existing.has(name)) return;
      out.push({ label: name, kind, insertText: snippet ? `${name}="$0"` : name, isSnippet: !!snippet, detail, documentation: doc || undefined, sortText: `1${rk}${name}`, range: ctx.range, retrigger: !!snippet && event, commitCharacters: ['='] });
    };
    for (const mi of env.p.q.membersOf(x.info, { inherited: true, publicOnly: true, includeStatic: false })) {
      const m = mi.member;
      if (m.kind === 'property' && (m.canWrite || m.source === 'dependency' || /^(?:ObservableCollection|List)</.test(m.type))) add(m.name, 'property', `${m.type}${m.source === 'dependency' ? ' (dependency property)' : ''}`, m.doc, '0', false);
      else if (m.kind === 'event') add(m.name, 'event', `event ${m.type}`, m.doc, '1', true);
    }
    const owner = catalogOwner(env, x.info);
    const ct = owner ? env.cat.findType(owner) : undefined;
    if (ct) {
      const known = new Set(out.map((e) => e.label));
      for (const [name, ref] of env.cat.props(ct)) if (!known.has(name)) add(name, 'property', ref.def.type, ref.def.doc ?? '', '2', false);
      for (const [name, ref] of env.cat.events(ct)) if (!known.has(name)) add(name, 'event', `event (${ref.def.args})`, ref.def.doc ?? '', '3', true);
    }
    return out;
  },
};

function expectedClassNames(env: ProjEnv): { full: string; note: string }[] {
  const base = basename(env.path).replace(/\.xaml$/i, '');
  const out: { full: string; note: string }[] = [];
  for (const t of env.p.q.index.typesByName(base)) out.push({ full: t.fullName, note: 'matches the file name' });
  if (!out.length) out.push({ full: `${env.p.info.rootNamespace}.${base}`, note: 'new class (code-behind not found)' });
  return out;
}

const classContributor: CompletionContributor = {
  id: 'wpf.xclass',
  match: ({ ctx }) => ctx.kind === 'attributeValue' && ctx.attribute.name.local === 'Class' && !ctx.element.parent,
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    if (!env || input.ctx.kind !== 'attributeValue') return [];
    const out: CompletionEntry[] = [];
    const seen = new Set<string>();
    for (const e of expectedClassNames(env)) {
      seen.add(e.full);
      out.push({ label: e.full, kind: 'class', insertText: e.full, detail: e.note, sortText: `0${e.full}`, range: input.ctx.range, preselect: out.length === 0 });
    }
    for (const t of env.p.q.index.allTypes()) {
      if (seen.has(t.fullName) || !t.isPartial || t.kind !== 'class') continue;
      out.push({ label: t.fullName, kind: 'class', insertText: t.fullName, detail: 'partial class', sortText: `1${t.fullName}`, range: input.ctx.range });
    }
    return out;
  },
};

/** TargetType= / DataType= → local and catalog types. */
const typeValueContributor: CompletionContributor = {
  id: 'wpf.typeValues',
  match: ({ ctx }) => ctx.kind === 'attributeValue' && (ctx.attribute.name.full === 'DataType' || ctx.attribute.name.full === 'x:DataType') && !ctx.attribute.isNamespaceDecl,
  provide(input: ContributorInput): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    const ctx = input.ctx;
    if (!env || ctx.kind !== 'attributeValue') return [];
    const out: CompletionEntry[] = [];
    for (const [prefix, uri] of namespaceScope(ctx.element)) {
      const nss = prefix ? env.p.q.namespacesForUri(uri) : undefined;
      for (const ns of nss ?? []) for (const t of env.p.q.typesInNamespace(ns)) out.push({ label: `${prefix}:${t.name}`, kind: 'class', insertText: `${prefix}:${t.name}`, detail: `${t.kind} · ${t.ns}`, sortText: `0${t.name}`, range: ctx.range });
    }
    return out;
  },
};

export const typeContributors: CompletionContributor[] = [xmlnsContributor, typesContributor, attributesContributor, classContributor, typeValueContributor];


