import type { Catalog } from '../catalog/catalog';
import { findAttribute, namespaceScope } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';
import { resolveAttribute, resolveElement } from './resolve';
import type { ElementInfo } from './resolve';
import type { DiagSeverityName, Sev, XamlDiagnostic, XamlSettings } from './types';
import { validateValue } from './values';

const MAX_MARKERS = 200;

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
export function diagnoseDocument(cat: Catalog, doc: XamlDocument, s: XamlSettings, schema: boolean): XamlDiagnostic[] {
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
    for (const a of el.attributes) checkAttribute(cat, s, out, el, info, a, unknown, names, keys, infos);
    if (!el.isPropertyElement) checkNameClash(cat, out, el, info);
  }

  // ---- grid indexes
  for (const el of doc.elements) {
    const p = el.parent;
    if (!p || p.isPropertyElement) continue;
    const pi = infos.get(p);
    if (!pi?.type || !cat.isSubtype(pi.type, 'Grid')) continue;
    for (const [attrName, defName, what] of [['Grid.Row', 'RowDefinitions', 'row'], ['Grid.Column', 'ColumnDefinitions', 'column']] as const) {
      const a = findAttribute(el, attrName);
      if (!a || !/^\d+$/.test(a.value.trim())) continue;
      const defs = p.children.find((c) => c.isPropertyElement && c.propName === defName);
      if (!defs || defs.children.length === 0 || defs.children.some((c) => c.isPropertyElement || !/Definition$/.test(c.name.local))) continue;
      const n = Number(a.value.trim());
      if (n >= defs.children.length) out.add(a.valueRange, `${attrName}="${n}" is outside the declared ${what}s (${defs.children.length} defined).`, 'xaml.gridIndex', sevOf(s.gridIndexes));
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
  return out.list;
}

function checkAttribute(
  cat: Catalog, s: XamlSettings, out: Out, el: XamlElement, info: ElementInfo, a: XamlAttribute, unknown: 'warning' | 'hint' | null,
  names: Map<XamlElement, Map<string, number>>, keys: Map<XamlElement, Map<string, number>>, infos: Map<XamlElement, ElementInfo>,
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
  if ((ai.kind === 'property' || ai.kind === 'attached') && ai.prop && info.complete && literal) {
    if (a.name.full === 'Name' && ai.kind === 'property' && a.value.trim() && !a.value.startsWith('{')) registerName(cat, out, el, a, names, infos, sevOf(s.duplicateNames));
    checkValue(cat, s, out, ai.prop.def, a);
  }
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
