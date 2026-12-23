import type { Catalog } from '../catalog/catalog';
import { findAttribute, namespaceScope } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';
import { attachedApplicability, attachedParent } from './attached';
import { expandedXml, gridDefinitionsOf, parseGridLengthList } from './gridLength';
import { resolveAttribute, resolveElement } from './resolve';
import type { ElementInfo } from './resolve';
import type { DiagSeverityName, Sev, XamlDiagnostic, XamlSettings } from './types';
import { validateValue } from './values';
import { newerThanProject } from './wpfVersion';
import { wpfMajorOf } from '../catalog/schema';
import type { WpfVersion } from '../catalog/schema';

const MAX_MARKERS = 200;

import { evaluateFontFamily } from './fontIndex';
import { INSPECTIONS, inspectionDiagnostics } from '../inspections/inspections';
const sevOf = (s: Sev): DiagSeverityName | null => (s === 'off' ? null : s);

class Out {
  readonly list: XamlDiagnostic[] = [];
  add(range: Range, message: string, code: string, severity: DiagSeverityName | null, unnecessary = false): void {
    if (!severity || this.list.length >= MAX_MARKERS) return;
    this.list.push({ range, message, code, severity, unnecessary });
  }
}

function isScopeRoot(cat: Catalog, el: XamlElement, info: ElementInfo): boolean {
  if (!el.parent) return true;
  if (el.isPropertyElement || !info.type) return false;
  return info.type.name === 'Style' || cat.isSubtype(info.type, 'FrameworkTemplate');
}

function scopeRootOf(cat: Catalog, el: XamlElement, infos: Map<XamlElement, ElementInfo>): XamlElement {
  for (let p = el.parent; p; p = p.parent) {
    const info = infos.get(p) ?? resolveElement(cat, p);
    if (isScopeRoot(cat, p, info)) return p;
  }
  return el;
}

function usedPrefixes(doc: XamlDocument): Set<string> {
  const used = new Set<string>();
  const re = /(?:^|[\s{,="'(])([A-Za-z_][\w.-]*):[A-Za-z_]/g;
  for (const el of doc.elements) {
    if (el.name.prefix) used.add(el.name.prefix);
    if (el.endTagName?.prefix) used.add(el.endTagName.prefix);
    for (const a of el.attributes) {
      if (a.name.prefix && a.name.prefix !== 'xmlns') used.add(a.name.prefix);
      if (a.name.full === 'mc:Ignorable') for (const t of a.value.split(/\s+/)) if (t) used.add(t);
      if (a.value.includes(':') && !a.isNamespaceDecl) {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(a.value))) used.add(m[1]);
      }
    }
    for (const t of el.text) if (doc.text.slice(t.start, t.end).includes(':')) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      const seg = doc.text.slice(t.start, t.end);
      while ((m = re.exec(seg))) used.add(m[1]);
    }
  }
  return used;
}

/** Structural diagnostics are always produced; schema checks only run for WPF documents (`schema = true`). */
export function diagnoseDocument(cat: Catalog, doc: XamlDocument, s: XamlSettings, schema: boolean, wpfMajor?: number): XamlDiagnostic[] {
  const out = new Out();
  for (const d of doc.diagnostics) out.add(d.range, d.message, d.code, d.severity, false);
  if (!schema) return out.list;

  const infos = new Map<XamlElement, ElementInfo>();
  const unknown = s.unknownSymbols === 'off' ? null : s.unknownSymbols === 'warning' ? 'warning' : 'hint';
  const names = new Map<XamlElement, Map<string, number>>();
  const keys = new Map<XamlElement, Map<string, number>>();

  for (const el of doc.elements) {
    const info = resolveElement(cat, el);
    infos.set(el, info);
    const scope = namespaceScope(el);
    const prefix = el.name.prefix;
    if (prefix && !scope.has(prefix) && prefix !== 'xml') {
      out.add(el.name.prefixRange as Range, `Namespace prefix '${prefix}' is not declared.`, 'xaml.unboundPrefix', 'error');
      continue;
    }
    if (el.name.local === '' || el.startTagUnterminated && el.name.local.endsWith('.')) continue;
    // ---- unknown element
    if (!info.type && info.nsId === 'presentation') {
      const local = el.isPropertyElement ? el.ownerName : el.name.local;
      out.add(el.isPropertyElement ? { start: el.name.localRange.start, end: el.name.localRange.start + local.length } : el.name.localRange,
        `Type '${local}' is not in the built-in catalog — may still be valid.`, 'xaml.unknownType', unknown);
    } else if (info.type && el.isPropertyElement) {
      if (!info.prop && info.complete) {
        out.add({ start: el.name.localRange.start + el.ownerName.length + 1, end: el.name.localRange.end }, `Property '${el.propName}' is not in the built-in catalog for '${info.type.name}' — may still be valid.`, 'xaml.unknownProperty', info.type.strict ? 'warning' : unknown);
      }
      const parent = el.parent;
      if (parent && !parent.isPropertyElement && !info.attached) {
        const pi = infos.get(parent) ?? resolveElement(cat, parent);
        if (pi.type && pi.complete && !cat.isSubtype(pi.type, info.type.name)) {
          out.add(el.name.range, `Property element '${el.name.full}' cannot be used inside '${parent.name.full}'.`, 'xaml.wrongOwner', sevOf(s.misplacedMembers));
        }
      }
    }
    // ---- attributes
    for (const a of el.attributes) checkAttribute(cat, s, out, el, info, a, unknown, names, keys, infos, wpfMajor);
    if (!el.isPropertyElement) checkNameClash(cat, out, el, info);
  }

  // ---- grid indexes (both definition forms: <Grid.ColumnDefinitions> children and the .NET 10 string shorthand)
  for (const el of doc.elements) {
    const p = el.parent;
    if (!p || p.isPropertyElement) continue;
    const pi = infos.get(p);
    if (!pi?.type || !cat.isSubtype(pi.type, 'Grid')) continue;
    for (const [attrName, axis, what] of [['Grid.Row', 'Row', 'row'], ['Grid.Column', 'Column', 'column']] as const) {
      const a = findAttribute(el, attrName);
      if (!a || !/^\d+$/.test(a.value.trim())) continue;
      const defs = gridDefinitionsOf(p, axis);
      if (defs.form === 'none' || defs.form === 'both' || defs.count <= 0 || !defs.simple) continue;
      const n = Number(a.value.trim());
      if (n >= defs.count) out.add(a.valueRange, `${attrName}="${n}" is outside the declared ${what}s (${defs.count} defined).`, 'xaml.gridIndex', sevOf(s.gridIndexes));
    }
  }

  // ---- unused prefixes
  if (s.unusedPrefixes !== 'off') {
    const used = usedPrefixes(doc);
    for (const el of doc.elements) {
      for (const a of el.attributes) {
        if (a.isNamespaceDecl && a.nsPrefix && !used.has(a.nsPrefix)) out.add(a.fullRange, `Namespace prefix '${a.nsPrefix}' is unused.`, 'xaml.unusedPrefix', 'hint', true);
      }
    }
  }
  // ---- W5 inspections (catalog-aware, document-local; project-wide ones live in project/providers)
  for (const d of inspectionDiagnostics({ cat }, doc, (id) => s.inspections?.[id] ?? INSPECTIONS[id].default, !!s.lowPower)) out.add(d.range, d.message, d.code, sevOf(d.severity === 'info' ? 'hint' : (d.severity as Sev)), !!d.unnecessary);
  return out.list;
}

function checkAttribute(
  cat: Catalog, s: XamlSettings, out: Out, el: XamlElement, info: ElementInfo, a: XamlAttribute, unknown: 'warning' | 'hint' | null,
  names: Map<XamlElement, Map<string, number>>, keys: Map<XamlElement, Map<string, number>>, infos: Map<XamlElement, ElementInfo>, wpfMajor?: number,
): void {
  if (a.isNamespaceDecl) return;
  const prefix = a.name.prefix;
  if (prefix && !namespaceScope(el).has(prefix) && prefix !== 'xml') {
    out.add(a.name.prefixRange as Range, `Namespace prefix '${prefix}' is not declared.`, 'xaml.unboundPrefix', 'error');
    return;
  }
  if (el.isPropertyElement) return;
  const ai = resolveAttribute(cat, info, a);
  const literal = a.hasEquals && a.terminated;
  if (literal && (ai.kind === 'property' || ai.kind === 'attached') && ai.prop?.def.kind === 'font') checkFont(s, out, a);
  if (ai.kind === 'directive') {
    const local = a.name.local;
    if (ai.nsId === 'xaml') {
      if (local === 'Class' && el.parent) out.add(a.name.range, "'x:Class' is only valid on the root element.", 'xaml.classNotRoot', sevOf(s.misplacedMembers));
      if ((local === 'Name') && literal && !a.value.startsWith('{') && a.value.trim()) registerName(cat, out, el, a, names, infos, sevOf(s.duplicateNames));
      if (local === 'Key' && literal && !a.value.startsWith('{') && a.value.trim()) registerKey(cat, out, el, a, keys, infos, sevOf(s.duplicateKeys));
    }
    if (ai.directive && literal) checkValue(cat, s, out, ai.directive, a);
    return;
  }
  if (ai.kind === 'unknown' && !prefix && info.type && info.complete && !a.name.local.includes('.')) {
    out.add(a.name.range, `'${a.name.local}' is not a known property or event of '${info.type.name}' in the built-in catalog — may still be valid.`, 'xaml.unknownAttribute', info.type.strict ? 'warning' : unknown);
    return;
  }
  if (ai.kind === 'property' && ai.prop?.def.kind === 'gridLengthList') {
    checkGridShorthand(s, out, el, a, wpfMajor);
    return;
  }
  if (ai.prop?.def.since) checkSince(s, out, a.name.range, ai.prop.def.since, wpfMajor, `'${a.name.full}'`);
  if (ai.kind === 'attached' && ai.prop && info.type && info.complete && !NO_ATTACHED_CHECK.has(info.type.name)) {
    const v = attachedApplicability(cat, ai.prop, el, attachedParent(cat, el));
    if (!v.ok) out.add(a.name.range, v.reason ?? `'${a.name.full}' is not applicable here.`, 'xaml.attachedNotApplicable', sevOf(s.attachedNotApplicable));
  }
  if ((ai.kind === 'property' || ai.kind === 'attached') && ai.prop && info.complete && literal) {
    if (a.name.full === 'Name' && ai.kind === 'property' && a.value.trim() && !a.value.startsWith('{')) registerName(cat, out, el, a, names, infos, sevOf(s.duplicateNames));
    checkValue(cat, s, out, ai.prop.def, a);
  }
}

const NO_ATTACHED_CHECK = new Set(['Setter', 'Trigger', 'DataTrigger', 'Condition', 'EventTrigger', 'Style', 'ResourceDictionary']);

/** `xaml.fontNotInstalled` (hint): plain family names of a FontFamily value that the host's installed-font list does not contain. */
function checkFont(s: XamlSettings, out: Out, a: XamlAttribute): void {
  const sev = sevOf(s.fontNotInstalled);
  if (!sev) return;
  const ev = evaluateFontFamily(a.value);
  if (!ev) return;
  for (const p of ev.parts) {
    if (p.status.state !== 'missing') continue;
    const fb = ev.effective ? `WPF will use '${ev.effective}' from the fallback list.` : 'WPF will fall back to its default font (Segoe UI / Global User Interface).';
    out.add({ start: a.valueRange.start + p.part.start, end: a.valueRange.start + p.part.end }, `Font '${p.part.text}' is not installed on this PC. ${fb}`, 'xaml.fontNotInstalled', sev);
  }
}

/** `xaml.featureNeedsNet<N>`: member newer than the project's WPF (hint only when no project is known). Never hides anything. */
function checkSince(s: XamlSettings, out: Out, range: Range, since: WpfVersion, wpfMajor: number | undefined, what: string): void {
  const v = newerThanProject(since, wpfMajor);
  if (v === 'no') return;
  const n = wpfMajorOf(since);
  const code = `xaml.featureNeedsNet${n}`;
  if (v === 'yes') out.add(range, `${what} needs WPF of .NET ${n} or newer, but the project targets .NET ${wpfMajor}. It will fail at load time.`, code, sevOf(s.featureNeedsNet));
  else if (s.featureNeedsNet !== 'off') out.add(range, `${what} needs WPF of .NET ${n} or newer (the target framework of the owning project is not known).`, code, 'hint');
}

function checkGridShorthand(s: XamlSettings, out: Out, el: XamlElement, a: XamlAttribute, wpfMajor: number | undefined): void {
  const sev = sevOf(s.gridShorthand);
  const axis = a.name.full === 'RowDefinitions' ? 'Row' : 'Column';
  if (el.children.some((c) => c.isPropertyElement && c.propName === a.name.full)) {
    out.add(a.name.range, `'${a.name.full}' is set twice: as an attribute and as <${el.name.local}.${a.name.full}>. WPF reports a duplicate property.`, 'xaml.gridShorthandDuplicate', sev);
  }
  const raw = a.raw;
  if (a.hasEquals && a.terminated && !raw.trim().startsWith('{')) {
    const r = parseGridLengthList(raw);
    if (!r.ok) out.add({ start: a.valueRange.start + r.start, end: a.valueRange.start + Math.max(r.end, r.start + 1) }, `${r.error} Example: ${axis}Definitions="Auto, *, 2*, 100".`, 'xaml.gridShorthandInvalid', sev);
  }
  checkSince(s, out, a.name.range, 'net10.0', wpfMajor, `The string form '${a.name.full}="…"' of Grid definitions`);
  void expandedXml;
}

/**
 * `Name` and `x:Name` on one element: both set the same property, WPF's markup compiler stops with MC3024
 * ("'Grid.Name' property has already been set and can be set only once") and writes no `*.g.cs` for the file.
 */
function checkNameClash(cat: Catalog, out: Out, el: XamlElement, info: ElementInfo): void {
  let xName: XamlAttribute | undefined;
  let plain: XamlAttribute | undefined;
  for (const a of el.attributes) {
    if (a.isNamespaceDecl || a.name.local !== 'Name') continue;
    if (!a.name.prefix) plain = a;
    else {
      const ai = resolveAttribute(cat, info, a);
      if (ai.kind === 'directive' && ai.nsId === 'xaml') xName = a;
    }
  }
  if (xName && plain) out.add(plain.fullRange, `'Name' and 'x:Name' are both set on <${el.name.local}>. WPF's markup compiler rejects this (MC3024: the Name property can be set only once), so no code-behind fields or InitializeComponent are generated for this file. Remove one of them.`, 'xaml.nameAndXName', 'error');
}

function checkValue(cat: Catalog, s: XamlSettings, out: Out, def: Parameters<typeof validateValue>[1], a: XamlAttribute): void {
  const sev = sevOf(s.invalidValues);
  if (!sev) return;
  const msg = validateValue(cat, def, a.value);
  if (msg) out.add(a.valueRange, msg, 'xaml.invalidValue', sev);
}

function registerName(cat: Catalog, out: Out, el: XamlElement, a: XamlAttribute, names: Map<XamlElement, Map<string, number>>, infos: Map<XamlElement, ElementInfo>, sev: DiagSeverityName | null): void {
  const root = scopeRootOf(cat, el, infos);
  let m = names.get(root);
  if (!m) names.set(root, (m = new Map()));
  const v = a.value.trim();
  const prev = m.get(v);
  if (prev !== undefined && prev !== el.id) out.add(a.valueRange, `Duplicate name '${v}' in this name scope.`, 'xaml.duplicateName', sev);
  else m.set(v, el.id);
}

function registerKey(cat: Catalog, out: Out, el: XamlElement, a: XamlAttribute, keys: Map<XamlElement, Map<string, number>>, infos: Map<XamlElement, ElementInfo>, sev: DiagSeverityName | null): void {
  const p = el.parent;
  if (!p) return;
  const pi = infos.get(p) ?? resolveElement(cat, p);
  const isDict = (!p.isPropertyElement && pi.type?.name === 'ResourceDictionary') || (p.isPropertyElement && p.propName === 'Resources');
  if (!isDict) return;
  let m = keys.get(p);
  if (!m) keys.set(p, (m = new Map()));
  const v = a.value.trim();
  const prev = m.get(v);
  if (prev !== undefined && prev !== el.id) out.add(a.valueRange, `Duplicate resource key '${v}' in this ResourceDictionary.`, 'xaml.duplicateKey', sev);
  else m.set(v, el.id);
}
