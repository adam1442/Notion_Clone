import type { MarkupExtension } from '../../parser/markup';
import { findAttribute } from '../../parser/queries';
import type { XamlElement } from '../../parser/types';
import type { CompletionContributor } from '../../service/contributors';
import { resolveElement, resolveAttribute } from '../../service/resolve';
import type { CompletionEntry } from '../../service/types';
import { basename } from '@/platform/path';
import { listMembers, parsePath, walkPath } from '../core/bindingPath';
import { argText, bindingParts, bindingSource, entryXType, extName, namedParam } from '../core/dataContext';
import type { ProjEnv } from '../core/project';
import { elementXType, resolveXType, xTypeToB, type BType } from '../core/xtypes';
import { swatch } from '../resources/preview';
import type { ResEntry } from '../resources/resourceIndex';
import { systemResourceKeys } from '../resources/systemResources';
import { nameOf, parseTypeRef } from '../xutil';
import { envFor, lineOf } from './envRegistry';

type MarkupCtx = Extract<import('../../service/context').CompletionContext, { kind: 'markup' }>;

/** The chain of markup extensions from the attribute root down to the one under the caret. */
function parentOf(root: MarkupExtension, target: MarkupExtension): { parent: MarkupExtension; param?: string } | undefined {
  const search = (e: MarkupExtension): { parent: MarkupExtension; param?: string } | undefined => {
    for (const p of e.named) if (p.value?.nested === target) return { parent: e, param: p.name };
    for (const a of e.positional) if (a.nested === target) return { parent: e };
    for (const n of e.nested) {
      const r = search(n);
      if (r) return r;
    }
    return undefined;
  };
  return search(root);
}

const BRUSHY = /Brush$/;
const KIND_TYPES: Record<string, RegExp> = { brush: BRUSHY, thickness: /^Thickness$/, double: /^Double$/, color: /^(Color|SolidColorBrush)$/, font: /^FontFamily$/, string: /^String$/ };

function entryDetail(e: ResEntry, tag: string): string {
  const sw = swatch(e.preview);
  return `${e.typeName}${e.preview ? ` ${sw} ${e.preview}` : ''}${tag ? ` · ${tag}` : ''}`;
}

function resourceEntries(env: ProjEnv, ctx: MarkupCtx, dynamic: boolean, offset: number): CompletionEntry[] {
  const vis = env.p.res.visibleAt(env.path, env.doc, offset, dynamic ? 'dynamic' : 'static', env.p.env());
  const parent = parentOf(ctx.root, ctx.mctx.ext);
  const consumer = ctx.attribute.name.local;
  const info = resolveElement(env.cat, ctx.element);
  const ainfo = resolveAttribute(env.cat, info, ctx.attribute);
  const propKind = ainfo.prop?.def.kind;
  const elType = ctx.element.isPropertyElement ? undefined : info.type;
  const out: CompletionEntry[] = [];
  const seen = new Set<string>();
  const before = env.doc.text.slice(Math.max(0, ctx.mctx.ext.range.start - 40), ctx.mctx.ext.range.start);
  const wantConverter = parent?.param === 'Converter' || /Converter$/.test(consumer) || /Converter\s*=\s*$/.test(before);
  const wantStyle = consumer === 'Style' || consumer === 'BasedOn' || /Style$/.test(consumer);
  const lineText = (e: ResEntry): number => lineOf(env.p.xamlText(e.file) ?? '', e.keyStart);

  const rankOf = (e: ResEntry): string | null => {
    const isStyle = e.typeName === 'Style';
    if (wantConverter) {
      const x = entryXType(env, e);
      const conv = x?.kind === 'cs' && (env.p.q.inheritsFrom(x.info, 'IValueConverter') || env.p.q.inheritsFrom(x.info, 'IMultiValueConverter'));
      return conv ? '0' : null;
    }
    if (wantStyle) {
      if (!isStyle) return null;
      if (elType && (e.targetType === elType.name || env.cat.isSubtypeName(elType.name, e.targetType))) return '0';
      return '1';
    }
    if (propKind && KIND_TYPES[propKind]) return KIND_TYPES[propKind].test(e.typeName) ? '0' : '2';
    return isStyle ? '3' : '1';
  };

  for (const [id, v] of vis.map) {
    const e = v.entry;
    if (e.implicit) continue;
    const rk = rankOf(e);
    if (rk === null) continue;
    seen.add(id);
    const where = v.origin === 'local' ? 'this file' : v.origin === 'application' ? 'App.xaml' : basename(e.file);
    out.push({
      label: e.key, kind: BRUSHY.test(e.typeName) || e.typeName === 'Color' ? 'color' : e.typeName === 'Style' ? 'class' : 'constant', insertText: e.key, detail: entryDetail(e, where),
      documentation: `**${e.key}** — \`${e.typeName}\`${e.preview ? ` ${swatch(e.preview)} \`${e.preview}\`` : ''}\n\nDefined in \`${basename(e.file)}:${lineText(e)}\`${v.shadowed.length ? `\n\nOverrides ${v.shadowed.length} other definition(s).` : ''}`,
      sortText: `0${rk}${v.origin === 'local' ? '0' : '1'}${e.key}`, range: ctx.range,
    });
  }
  for (const [id, e] of vis.forward) {
    if (seen.has(id) || e.implicit || dynamic) continue;
    out.push({ label: e.key, kind: 'constant', insertText: e.key, detail: `${e.typeName} · defined later in this file (forward reference)`, sortText: `5${e.key}`, range: ctx.range });
  }
  for (const e of env.p.res.projectWide()) {
    if (e.implicit || vis.map.has(e.id) || seen.has(e.id)) continue;
    const rk = rankOf(e);
    if (rk === null) continue;
    seen.add(e.id);
    out.push({ label: e.key, kind: 'constant', insertText: e.key, detail: entryDetail(e, `${basename(e.file)} (project-wide)`), documentation: 'Not merged into the scope of this file — add the dictionary to MergedDictionaries.', sortText: `8${rk}${e.key}`, range: ctx.range });
  }
  if (dynamic) for (const k of systemResourceKeys()) out.push({ label: k.label, kind: 'constant', insertText: k.insert, detail: `system ${k.kind}`, sortText: `9${k.label}`, range: ctx.range });
  return out;
}

function pathEntries(env: ProjEnv, ctx: MarkupCtx, offset: number): CompletionEntry[] {
  const ext = ctx.mctx.ext;
  const el = ctx.element;
  const tokStart = ctx.mctx.replace.start;
  const typed = env.doc.text.slice(tokStart, offset);
  const lastDot = typed.lastIndexOf('.');
  const before = lastDot < 0 ? '' : typed.slice(0, lastDot);
  const parts = bindingParts(env, ext);
  const src = bindingSource(env, el, parts);
  if (!src.bt) return [];
  let bt: BType | undefined = src.bt;
  if (before) {
    const { segs, opaque } = parsePath(before, tokStart);
    if (opaque) return [];
    const walk = walkPath(env, src.bt, segs);
    if (walk.failedAt >= 0 || !walk.end) return [];
    bt = walk.end;
  }
  const range = { start: tokStart + (lastDot < 0 ? 0 : lastDot + 1), end: ctx.range.end };
  const wantCommand = /Command$/.test(ctx.attribute.name.local);
  const lm = listMembers(env, bt);
  const out: CompletionEntry[] = [];
  for (const m of lm.entries) {
    if (m.kind === 'method' || m.kind === 'event') continue;
    if (m.access === 'private' || m.access === 'protected') continue;
    const rk = (m.isCommand ? 1 : 0) ^ (wantCommand ? 1 : 0) ? '1' : '0';
    out.push({
      label: m.name, kind: m.isCommand ? 'function' : m.kind === 'field' ? 'variable' : 'property', insertText: m.name, detail: `${m.type}${m.generated ? ' (generated)' : ''}`,
      documentation: `${m.doc ? `${m.doc}\n\n` : ''}${m.generated ? 'Generated by CommunityToolkit.Mvvm\n\n' : ''}Declared on ${m.declaring}`, sortText: `0${rk}${m.name}`, range, commitCharacters: ['.', ',', '}', ' '],
    });
  }
  return out;
}

function elementNameEntries(env: ProjEnv, ctx: MarkupCtx): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  for (const el of env.doc.elements) {
    const n = nameOf(el);
    if (!n || el.isPropertyElement) continue;
    out.push({ label: n, kind: 'variable', insertText: n, detail: el.name.full, sortText: `0${n}`, range: ctx.range });
  }
  return out;
}

function templateBindingEntries(env: ProjEnv, ctx: MarkupCtx): CompletionEntry[] {
  let target: BType | undefined;
  for (let p: XamlElement | null = ctx.element; p; p = p.parent) {
    if (p.isPropertyElement) continue;
    const tt = findAttribute(p, 'TargetType')?.value;
    if (tt && (p.name.local === 'ControlTemplate' || p.name.local === 'Style')) {
      const r = parseTypeRef(tt);
      const x = r ? resolveXType(env, p, r.prefix, r.name) : undefined;
      if (x) target = xTypeToB(env, x);
      break;
    }
  }
  if (!target) return [];
  return listMembers(env, target).entries.filter((m) => m.kind === 'property').map((m) => ({
    label: m.name, kind: 'property' as const, insertText: m.name, detail: m.type, documentation: m.doc || undefined, sortText: `0${m.name}`, range: ctx.range,
  }));
}

const bindingContributor: CompletionContributor = {
  id: 'wpf.markup',
  match: ({ ctx }) => ctx.kind === 'markup',
  provide(input): CompletionEntry[] {
    const env = envFor(input.doc, input.catalog);
    const ctx = input.ctx;
    if (!env || ctx.kind !== 'markup') return [];
    const ext = ctx.mctx.ext;
    const name = extName(ext);
    const kind = ctx.mctx.kind;
    const param = ctx.mctx.param?.name;
    const first = (kind === 'positional' && ctx.mctx.argIndex === 0) || (kind === 'paramName' && ctx.mctx.positionalAllowed && ctx.mctx.argIndex === 0 && ext.positional.length === 0);
    if (name === 'Binding') {
      if (first || (kind === 'paramValue' && param === 'Path')) return pathEntries(env, ctx, input.offset);
      if (kind === 'paramValue' && param === 'ElementName') return elementNameEntries(env, ctx);
      return [];
    }
    if (name === 'StaticResource' || name === 'DynamicResource') {
      if (first || (kind === 'paramValue' && param === 'ResourceKey')) return resourceEntries(env, ctx, name === 'DynamicResource', input.offset);
      return [];
    }
    if (name === 'TemplateBinding' && (kind === 'positional' || first || (kind === 'paramValue' && param === 'Property'))) return templateBindingEntries(env, ctx);
    return [];
  },
};

export const bindingContributors: CompletionContributor[] = [bindingContributor];

export { elementXType, namedParam, argText };
