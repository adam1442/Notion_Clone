import { elementAt, findAttribute, namespaceScope } from '../../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../../parser/types';
import type { DiagSeverityName, Sev, XamlDiagnostic } from '../../service/types';
import { basename } from '@/platform/path';
import { argText, entryXType, extName, namedParam, resolveBinding } from '../core/dataContext';
import { forEachMarkup } from '../core/markupWalk';
import { resolveElement } from '../../service/resolve';
import type { ProjEnv } from '../core/project';
import { elementXType } from '../core/xtypes';
import { fkey } from '../resources/resourceIndex';
import { clrNamespaceOf, nameOf, xAttr } from '../xutil';
import { eventOfAttribute } from './completeEvents';
import { unusedResourcesIn } from '../../inspections/unusedResources';

const CAP = 120;
const sev = (s: Sev, floor: DiagSeverityName = 'hint'): DiagSeverityName | null => (s === 'off' ? null : s === 'hint' && floor !== 'hint' ? floor : s);

class Sink {
  readonly list: XamlDiagnostic[] = [];
  add(range: Range, message: string, code: string, severity: DiagSeverityName | null): void {
    if (severity && this.list.length < CAP) this.list.push({ range, message, code, severity });
  }
}

/** Drops built-in "unknown element/attribute" findings for elements that are project types (the catalog cannot know them). */
function filterBase(env: ProjEnv, base: XamlDiagnostic[]): XamlDiagnostic[] {
  return base.filter((d) => {
    if (d.code !== 'xaml.unknownType' && d.code !== 'xaml.unknownProperty' && d.code !== 'xaml.unknownAttribute' && d.code !== 'xaml.wrongOwner') return true;
    const el = elementAt(env.doc, Math.min(d.range.start + 1, env.doc.text.length));
    const x = el ? elementXType(env, el) : undefined;
    if (!el || x?.kind !== 'cs') return true;
    // keep them when the whole base chain of this very type is known (an `x:Class` root resolves to its base element instead)
    const info = resolveElement(env.cat, el);
    return info.complete && info.type?.name === x.info.name;
  });
}

function checkTypes(env: ProjEnv, out: Sink): void {
  const { p, doc } = env;
  for (const el of doc.elements) {
    if (!el.name.prefix) continue;
    const uri = namespaceScope(el).get(el.name.prefix);
    const nsId = uri ? env.cat.nsIdForUri(uri) : null;
    if (!uri || (nsId && !nsId.startsWith('cs:'))) continue;
    const nss = p.q.namespacesForUri(uri);
    const local = el.isPropertyElement ? el.ownerName : el.name.local;
    const range = el.name.localRange;
    const clr = clrNamespaceOf(uri);
    if (!nss) {
      continue;
    }
    if (nss.some((ns) => p.q.findType(`${ns}.${local}`)) || (nsId && env.cat.getType(nsId, local))) continue;
    const known = nss.some((ns) => p.q.typesInNamespace(ns).length > 0);
    if (known) out.add(range, `Type '${local}' was not found in namespace '${nss.join("', '")}'.`, 'wpf.unknownLocalType', 'warning');
    else if (clr && !/;\s*assembly\s*=/i.test(uri)) out.add(el.name.range, `Namespace '${nss[0]}' was not found in this project.`, 'wpf.unknownNamespace', 'hint');
  }
}

function checkClass(env: ProjEnv, out: Sink): void {
  const root = env.doc.root;
  const a = root ? xAttr(root, 'Class') : undefined;
  if (!a || !a.value) return;
  if (!env.p.cs.getType(a.value)) out.add(a.valueRange, `x:Class '${a.value}' was not found in the project (is the code-behind class missing or in another namespace?).`, 'wpf.classNotFound', 'warning');
}

function checkHandlers(env: ProjEnv, out: Sink): void {
  const cls = env.p.classOf(env.doc);
  if (!cls) return;
  const methods = new Set(env.p.q.membersOf(cls, { inherited: true, kinds: ['method'] }).map((m) => m.member.name));
  for (const el of env.doc.elements) {
    for (const a of el.attributes) {
      if (a.isNamespaceDecl || !a.value || a.value.startsWith('{')) continue;
      if (a.name.prefix && !a.name.local.includes('.')) continue;
      const ev = eventOfAttribute(env, el, a.name.full);
      if (ev && !methods.has(a.value)) out.add(a.valueRange, `Event handler '${a.value}' was not found in ${cls.name} (code-behind). Use quick fix to create it.`, 'wpf.handlerMissing', 'warning');
    }
  }
}

function checkMarkup(env: ProjEnv, out: Sink): void {
  const { p, doc } = env;
  const resSev = env.settings.resourceDiagnostics;
  const bindSev = env.settings.bindingDiagnostics;
  const names = new Set<string>();
  for (const el of doc.elements) {
    const n = nameOf(el);
    if (n) names.add(n);
  }
  forEachMarkup(doc, (r) => {
    const name = extName(r.ext);
    if (name === 'StaticResource' || name === 'DynamicResource') {
      const arg = r.ext.positional[0] ?? namedParam(r.ext, 'ResourceKey')?.value;
      if (!arg || arg.nested) return;
      const key = argText(env, arg).text;
      if (!key) return;
      const dynamic = name === 'DynamicResource';
      const vis = p.res.visibleAt(env.path, doc, r.ext.range.start, dynamic ? 'dynamic' : 'static', p.env());
      if (vis.map.has(key)) return;
      const range = argText(env, arg).range;
      if (!dynamic && vis.forward.has(key)) {
        out.add(range, `Resource '${key}' is defined later in this file. A StaticResource must be defined before it is used (move the definition up or use DynamicResource).`, 'wpf.resourceForward', sev(resSev, 'warning'));
        return;
      }
      const wide = p.res.projectWide().find((e) => e.id === key);
      if (vis.incomplete) out.add(range, `Resource '${key}' was not found in the resolvable scope (some merged dictionaries could not be resolved).`, 'wpf.resourceNotFound', sev(resSev) === null ? null : 'hint');
      else if (wide) out.add(range, `Resource '${key}' is defined in ${basename(wide.file)} but that dictionary is not merged into the scope of this file.`, 'wpf.resourceNotFound', sev(resSev, dynamic ? 'hint' : 'warning'));
      else out.add(range, `Resource '${key}' was not found in the visible scope${dynamic ? '' : ' — a StaticResource throws at runtime'}.`, 'wpf.resourceNotFound', dynamic ? sev(resSev) && 'hint' : sev(resSev, 'warning'));
      return;
    }
    if (name !== 'Binding') return;
    const res = resolveBinding(env, r.el, r.ext);
    const en = res.parts.elementName?.value;
    if (en) {
      const n = argText(env, en).text;
      if (n && !names.has(n)) out.add(argText(env, en).range, `ElementName '${n}' does not match any x:Name in this file.`, 'wpf.elementName', sev(bindSev, 'warning') ?? null);
    }
    if (res.walk && res.walk.failedAt >= 0 && !res.src.unknown) {
      const step = res.walk.steps[res.walk.failedAt];
      const owner = res.walk.failedAt === 0 ? res.src.bt : undefined;
      const tn = owner ? (owner.kind === 'cat' ? owner.type.name : owner.ty.info?.name ?? owner.ty.name) : 'the previous type';
      out.add({ start: step.seg.start, end: step.seg.end }, `Property '${step.seg.name}' was not found on ${tn}. (${res.src.note})`, 'wpf.bindingPath', sev(bindSev));
    }
    const conv = res.parts.converter?.value?.nested;
    if (conv && (extName(conv) === 'StaticResource' || extName(conv) === 'DynamicResource') && conv.positional[0] && !conv.positional[0].nested) {
      const key = argText(env, conv.positional[0]).text;
      const entry = p.res.visibleAt(env.path, doc, conv.range.start, 'dynamic', p.env()).map.get(key)?.entry;
      const x = entry ? entryXType(env, entry) : undefined;
      const csBad = x?.kind === 'cs' && !p.q.isOpen(x.info) && !p.q.inheritsFrom(x.info, 'IValueConverter') && !p.q.inheritsFrom(x.info, 'IMultiValueConverter');
      const catBad = x?.kind === 'cat' && !env.cat.isSubtypeName(x.type.name, 'IValueConverter');
      if (x && (csBad || catBad)) {
        const tn = x.kind === 'cs' ? x.info.name : x.type.name;
        out.add(argText(env, conv.positional[0]).range, `'${key}' (${tn}) does not implement IValueConverter.`, 'wpf.converterType', sev(resSev, 'warning'));
      }
    }
  });
}

function checkMerged(env: ProjEnv, out: Sink): void {
  const live = env.p.res.scanLive(env.path, env.doc);
  for (const d of live.dicts) {
    const seen = new Map<string, string>();
    for (const m of d.merged) {
      if (m.inline) continue;
      const r = env.p.res.resolveSource(m.source, env.path, env.p.env());
      if (!r.file) continue;
      if (fkey(r.file.path) === fkey(env.path)) {
        out.add(m.range, 'A dictionary cannot merge itself.', 'wpf.mergeCycle', 'warning');
        continue;
      }
      const ids = new Set<string>();
      for (const sub of r.file.dicts) if (sub.ownerIsRoot) for (const e of sub.entries) ids.add(e.id);
      const own = new Set(d.entries.map((e) => e.id));
      for (const e of d.entries) if (ids.has(e.id) && !e.implicit) out.add({ start: e.keyStart, end: e.keyEnd }, `Key '${e.key}' is also defined in ${basename(r.file.path)}; this definition overrides it.`, 'wpf.duplicateMerged', 'info');
      for (const id of ids) {
        const prev = seen.get(id);
        if (prev && prev !== r.file.path && !own.has(id)) out.add(m.range, `Key '${id.replace(/^type:\w:/, '')}' is defined in both ${basename(prev)} and ${basename(r.file.path)}; the later dictionary wins.`, 'wpf.duplicateMerged', 'info');
        seen.set(id, r.file.path);
      }
    }
  }
}

export function projectDiagnose(env: ProjEnv, base: XamlDiagnostic[]): XamlDiagnostic[] {
  const out = new Sink();
  const kept = filterBase(env, base);
  if (!env.p.ready) return kept;
  checkClass(env, out);
  checkTypes(env, out);
  checkHandlers(env, out);
  checkMarkup(env, out);
  checkMerged(env, out);
  for (const u of unusedResourcesIn(env)) out.add(u.range, `Resource '${u.key}' is never used (no StaticResource/DynamicResource in XAML, no FindResource("${u.key}") in C#).`, 'xaml.unusedResource', sev(env.settings.unusedResources ?? 'off'));
  return [...kept, ...out.list];
}

export type { XamlDocument, XamlElement };
export { findAttribute };
