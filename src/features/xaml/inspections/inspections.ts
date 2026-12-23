/**
 * W5 — Rider-class WPF inspections (pure, catalog-optional, no project needed). Every rule returns `Finding`s with a stable `code`;
 * `inspectionDiagnostics` maps them to markers (severity per `xaml.inspections.<id>`), `inspections/fixes.ts` offers the Alt+Enter fixes.
 *
 * Precision over recall: a rule only fires when WPF semantics make the finding certain (the rule docs say what is skipped).
 */
import type { Catalog } from '../catalog/catalog';
import { findAttribute } from '../parser/queries';
import type { Range, XamlAttribute, XamlDocument, XamlElement } from '../parser/types';
import { gridDefinitionsOf } from '../service/gridLength';
import type { Sev, XamlDiagnostic } from '../service/types';

export type InspectionId = 'virtualization' | 'redundantAttribute' | 'redundantContainer' | 'simplifyThickness' | 'emptyText' | 'gridOverlap' | 'duplicateSetter' | 'basedOnCycle' | 'unusedResource' | 'expandedEmpty';

export interface InspectionDef {
  code: string;
  title: string;
  description: string;
  default: Sev;
}

export const INSPECTIONS: Record<InspectionId, InspectionDef> = {
  virtualization: { code: 'xaml.virtualizationKiller', title: 'UI virtualization is disabled', description: 'A data-bound ListBox/ListView/DataGrid/TreeView/ItemsControl inside a ScrollViewer or vertical StackPanel, CanContentScroll="False", IsVirtualizing="False" or a non-virtualizing ItemsPanel creates every row at once (slow and memory hungry on weak PCs).', default: 'warning' },
  redundantAttribute: { code: 'xaml.redundantAttribute', title: 'Redundant attribute (equals the WPF default)', description: 'Grid.Row="0", Margin="0", Visibility="Visible", HorizontalAlignment="Stretch" … on elements where that is the framework default.', default: 'hint' },
  redundantContainer: { code: 'xaml.redundantContainer', title: 'Redundant container', description: 'A Grid/Border (or a StackPanel in a StackPanel) without attributes that wraps a single child.', default: 'hint' },
  simplifyThickness: { code: 'xaml.simplifyThickness', title: 'Simplify Thickness', description: 'Margin="5,5,5,5" → Margin="5".', default: 'hint' },
  emptyText: { code: 'xaml.emptyText', title: 'Empty TextBlock / Label', description: 'A TextBlock/Label with no text, binding, name or style that does nothing.', default: 'hint' },
  gridOverlap: { code: 'xaml.gridOverlap', title: 'Grid children share the default cell', description: 'Two or more children of a multi-row/column Grid have no Grid.Row/Grid.Column and overlap in cell (0,0).', default: 'hint' },
  duplicateSetter: { code: 'xaml.duplicateSetter', title: 'Duplicate Setter', description: 'The same Property (and TargetName) is set twice in one Style/Trigger; only the last one counts.', default: 'warning' },
  basedOnCycle: { code: 'xaml.styleBasedOnCycle', title: 'Style BasedOn cycle', description: 'Style A is based on B which is (indirectly) based on A — WPF throws at load time.', default: 'error' },
  unusedResource: { code: 'xaml.unusedResource', title: 'Unused resource', description: 'x:Key resource that no XAML file references (StaticResource/DynamicResource) and no C# FindResource("…") uses. Project-wide; skipped in Power Save.', default: 'hint' },
  expandedEmpty: { code: 'xaml.expandedEmptyElement', title: 'Empty element written with end tag', description: '<Foo></Foo> can be <Foo />.', default: 'off' },
};
export const INSPECTION_IDS = Object.keys(INSPECTIONS) as InspectionId[];

export interface Finding {
  id: InspectionId;
  code: string;
  message: string;
  /** Marker range. */
  range: Range;
  /** Range in which the caret must be for the quick fix to be offered. */
  hit: Range;
  el: XamlElement;
  attr?: XamlAttribute;
  /** Rule specific: `scrollviewer` | `stackpanel` | `itemspanel` | `attribute` …, the redundant value, the duplicate partner … */
  kind?: string;
  other?: XamlElement;
  unnecessary?: boolean;
}

/** WPF framework defaults that are safe to call redundant (type applicability is checked against the catalog when available). */
export const DEFAULTS: { prop: string; values: string[]; base: 'FrameworkElement' | 'UIElement' | 'Grid-child' }[] = [
  { prop: 'Grid.Row', values: ['0'], base: 'Grid-child' },
  { prop: 'Grid.Column', values: ['0'], base: 'Grid-child' },
  { prop: 'Grid.RowSpan', values: ['1'], base: 'Grid-child' },
  { prop: 'Grid.ColumnSpan', values: ['1'], base: 'Grid-child' },
  { prop: 'Margin', values: ['0', '0,0', '0,0,0,0', '0 0 0 0'], base: 'FrameworkElement' },
  { prop: 'Visibility', values: ['Visible'], base: 'UIElement' },
  { prop: 'HorizontalAlignment', values: ['Stretch'], base: 'FrameworkElement' },
  { prop: 'VerticalAlignment', values: ['Stretch'], base: 'FrameworkElement' },
  { prop: 'IsEnabled', values: ['True'], base: 'UIElement' },
  { prop: 'IsHitTestVisible', values: ['True'], base: 'UIElement' },
  { prop: 'Opacity', values: ['1', '1.0'], base: 'UIElement' },
];

const ITEMS_HOSTS = new Set(['ListBox', 'ListView', 'DataGrid', 'TreeView', 'ItemsControl']);
const TEMPLATE_STOP = new Set(['DataTemplate', 'ControlTemplate', 'ItemsPanelTemplate', 'HierarchicalDataTemplate', 'Style', 'ResourceDictionary', 'FrameworkTemplate']);

export interface InspectEnv {
  cat?: Catalog;
}

const is = (env: InspectEnv, el: XamlElement, base: string): boolean => {
  if (el.isPropertyElement) return false;
  if (el.name.local === base) return true;
  const t = env.cat?.findType(el.name.local);
  return !!t && env.cat!.isSubtype(t, base);
};
const attr = (el: XamlElement, name: string): XamlAttribute | undefined => findAttribute(el, name);
const num = (v: string | undefined): boolean => !!v && /^\s*\d+(\.\d+)?\s*$/.test(v);
const constrained = (el: XamlElement): boolean => num(attr(el, 'Height')?.value) || num(attr(el, 'MaxHeight')?.value);
const nameTagRange = (el: XamlElement): Range => el.name.range;
const isFalse = (v: string | undefined): boolean => !!v && /^\s*false\s*$/i.test(v);

function itemsHost(env: InspectEnv, el: XamlElement): boolean {
  if (el.isPropertyElement) return false;
  if (ITEMS_HOSTS.has(el.name.local)) return true;
  return is(env, el, 'ListBox') || is(env, el, 'DataGrid') || is(env, el, 'TreeView');
}

/** Has a data source or many inline items — otherwise the list is small and virtualization is irrelevant. */
function hasManyItems(el: XamlElement): boolean {
  if (attr(el, 'ItemsSource')) return true;
  return el.children.filter((c) => !c.isPropertyElement).length >= 20;
}

function virtualization(env: InspectEnv, doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.virtualization;
  for (const el of doc.elements) {
    if (el.isPropertyElement) continue;
    // ---- attributes that switch virtualization off (on the items host itself)
    if (itemsHost(env, el)) {
      for (const [name, why] of [
        ['VirtualizingPanel.IsVirtualizing', 'VirtualizingPanel.IsVirtualizing="False"'], ['VirtualizingStackPanel.IsVirtualizing', 'VirtualizingStackPanel.IsVirtualizing="False"'],
        ['ScrollViewer.CanContentScroll', 'ScrollViewer.CanContentScroll="False" (item-based scrolling is what virtualization needs)'], ['EnableRowVirtualization', 'EnableRowVirtualization="False"'],
        ['EnableColumnVirtualization', 'EnableColumnVirtualization="False"'],
      ] as const) {
        const a = attr(el, name);
        if (a && isFalse(a.value)) out.push({ id: 'virtualization', code: F.code, message: `${why} disables UI virtualization: every item gets a container up front (memory and start-up cost grow with the list).`, range: a.fullRange, hit: a.fullRange, el, attr: a, kind: 'attribute' });
      }
      if (!hasManyItems(el)) continue;
      // ---- wrapping ScrollViewer / vertical StackPanel give the list unlimited height → nothing is virtualized
      let blocked = constrained(el);
      for (let p = el.parent; p && !blocked; p = p.parent) {
        if (!p.isPropertyElement && TEMPLATE_STOP.has(p.name.local)) break;
        if (p.isPropertyElement) {
          if (/\.(Resources|Triggers)$/.test(p.name.local)) break;
          continue;
        }
        if (is(env, p, 'ScrollViewer')) {
          const v = attr(p, 'VerticalScrollBarVisibility')?.value;
          if (v && /^disabled$/i.test(v.trim())) break;
          out.push({ id: 'virtualization', code: F.code, message: `<${el.name.local}> inside a ScrollViewer is measured with unlimited height, so UI virtualization is off and all items are created. Remove the ScrollViewer (the list scrolls itself) or give the list a fixed Height.`, range: nameTagRange(el), hit: el.startTag, el, other: p, kind: 'scrollviewer' });
          break;
        }
        if (is(env, p, 'StackPanel') && !/^horizontal$/i.test(attr(p, 'Orientation')?.value.trim() ?? '')) {
          out.push({ id: 'virtualization', code: F.code, message: `<${el.name.local}> inside a vertical StackPanel gets unlimited height, so UI virtualization is off and all items are created. Use a Grid row (*) or DockPanel instead, or give the list a fixed Height.`, range: nameTagRange(el), hit: el.startTag, el, other: p, kind: 'stackpanel' });
          break;
        }
        if (constrained(p)) blocked = true;
      }
    }
  }
  // ---- <ListBox.ItemsPanel><ItemsPanelTemplate><StackPanel/> : a non-virtualizing panel
  for (const el of doc.elements) {
    if (el.isPropertyElement || (el.name.local !== 'StackPanel' && el.name.local !== 'WrapPanel')) continue;
    const tpl = el.parent;
    const prop = tpl?.parent;
    if (!tpl || !prop || tpl.name.local !== 'ItemsPanelTemplate' || !prop.isPropertyElement || prop.propName !== 'ItemsPanel') continue;
    const host = prop.parent;
    if (!host || !itemsHost(env, host) || !hasManyItems(host)) continue;
    out.push({
      id: 'virtualization', code: F.code, el, other: host, kind: 'itemspanel', range: nameTagRange(el), hit: el.startTag,
      message: el.name.local === 'StackPanel'
        ? 'A plain StackPanel as ItemsPanel does not virtualize: all items are created. Use VirtualizingStackPanel.'
        : 'WrapPanel does not virtualize: all items are created. For big collections prefer a virtualizing panel (VirtualizingStackPanel) or a fixed-size grid.',
    });
  }
}

function redundantAttributes(env: InspectEnv, doc: XamlDocument, out: Finding[]): void {
  const R = INSPECTIONS.redundantAttribute;
  const T = INSPECTIONS.simplifyThickness;
  for (const el of doc.elements) {
    if (el.isPropertyElement || el.attributes.length === 0) continue;
    const parentIsGrid = !!el.parent && !el.parent.isPropertyElement && is(env, el.parent, 'Grid');
    // an explicit default may deliberately override a Style, so elements with Style= are skipped
    const styled = !!attr(el, 'Style');
    for (const a of el.attributes) {
      if (a.isNamespaceDecl || !a.terminated || !a.hasEquals) continue;
      const v = a.value.trim();
      if (v.startsWith('{')) continue;
      const def = DEFAULTS.find((d) => d.prop === a.name.full);
      if (def && def.values.includes(v)) {
        if (def.base === 'Grid-child') {
          if (!parentIsGrid) continue;
          // an explicit Grid.Row="0" next to siblings that use Grid.Row="1…" is written for readability, not noise
          if (el.parent!.children.some((c) => c !== el && attr(c, a.name.full) && attr(c, a.name.full)!.value.trim() !== v)) continue;
        }
        if (def.base !== 'Grid-child') {
          if (styled) continue;
          if (env.cat) {
            const t = env.cat.findType(el.name.local);
            if (!t || !env.cat.isSubtype(t, def.base)) continue;
          } else if (el.name.local === 'Setter' || /^(?:Window|Application|ResourceDictionary)$/.test(el.name.local)) continue;
        }
        out.push({ id: 'redundantAttribute', code: R.code, message: `${a.name.full}="${a.value}" is the WPF default and can be removed.`, range: a.fullRange, hit: a.fullRange, el, attr: a, kind: v, unnecessary: true });
        continue;
      }
      if (/^(?:Margin|Padding|BorderThickness)$/.test(a.name.full)) {
        const parts = v.split(/[\s,]+/).filter(Boolean);
        if ((parts.length === 2 || parts.length === 4) && parts.every((p) => p === parts[0]) && /^-?\d+(\.\d+)?$/.test(parts[0]) && Number(parts[0]) !== 0) {
          out.push({ id: 'simplifyThickness', code: T.code, message: `${a.name.full}="${a.value}" can be written as ${a.name.full}="${parts[0]}".`, range: a.valueRange, hit: a.fullRange, el, attr: a, kind: parts[0] });
        }
      }
    }
  }
}

function redundantContainers(env: InspectEnv, doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.redundantContainer;
  for (const el of doc.elements) {
    if (el.isPropertyElement || !el.parent || el.selfClosing || el.attributes.length !== 0 || el.text.length) continue;
    const n = el.name.local;
    if (el.name.prefix || (n !== 'Grid' && n !== 'Border' && n !== 'StackPanel')) continue;
    if (el.children.length !== 1 || el.children[0].isPropertyElement) continue;
    if (doc.text.slice(el.startTag.end, el.endTag?.start ?? el.startTag.end).includes('<!--')) continue;
    const parent = el.parent;
    if (n === 'StackPanel') {
      // a vertical StackPanel around one child changes layout in most parents (the child stops stretching vertically); only flag where it is provably neutral
      if (parent.isPropertyElement || !is(env, parent, 'StackPanel') || /^horizontal$/i.test(attr(parent, 'Orientation')?.value.trim() ?? '')) continue;
    }
    out.push({ id: 'redundantContainer', code: F.code, message: `<${n}> without attributes wraps a single element and can be removed.`, range: nameTagRange(el), hit: el.startTag, el, other: el.children[0] });
  }
}

const TEXT_BUSY = new Set(['Text', 'Content', 'Name', 'x:Name', 'Style', 'Tag', 'DataContext', 'Uid', 'x:Uid', 'Width', 'Height', 'MinWidth', 'MinHeight', 'Padding', 'Background', 'BorderBrush', 'BorderThickness', 'Target', 'ContentStringFormat', 'ToolTip', 'Visibility', 'x:FieldModifier', 'x:Key']);
function emptyTexts(doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.emptyText;
  for (const el of doc.elements) {
    if (el.isPropertyElement || (el.name.local !== 'TextBlock' && el.name.local !== 'Label') || el.name.prefix) continue;
    if (el.children.length || el.text.length) continue;
    if (el.attributes.some((a) => TEXT_BUSY.has(a.name.full) || a.value.trim().startsWith('{') || a.name.prefix === 'd' || (a.name.local.includes('.') && !/^(?:Grid|DockPanel|Canvas)\./.test(a.name.full)))) continue;
    if (el.parent?.isPropertyElement && /\.(Header|Content|Resources|ToolTip)$/.test(el.parent.name.local)) continue;
    if (el.parent && TEMPLATE_STOP.has(el.parent.name.local)) continue;
    out.push({ id: 'emptyText', code: F.code, message: `Empty <${el.name.local}> (no text, binding, name or style) renders nothing.`, range: nameTagRange(el), hit: el.range, el });
  }
}

function gridOverlap(env: InspectEnv, doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.gridOverlap;
  for (const g of doc.elements) {
    if (g.isPropertyElement || !is(env, g, 'Grid')) continue;
    const rows = gridDefinitionsOf(g, 'Row');
    const cols = gridDefinitionsOf(g, 'Column');
    const multi = ((rows.form === 'attribute' || rows.form === 'elements') && rows.count > 1) || ((cols.form === 'attribute' || cols.form === 'elements') && cols.count > 1);
    if (!multi) continue;
    const loose = g.children.filter((c) => !c.isPropertyElement && !attr(c, 'Grid.Row') && !attr(c, 'Grid.Column') && !attr(c, 'Grid.RowSpan') && !attr(c, 'Grid.ColumnSpan'));
    const visual = loose.filter((c) => {
      if (c.name.prefix) return false;
      const t = env.cat?.findType(c.name.local);
      return env.cat ? !!t && env.cat.isSubtype(t, 'UIElement') : true;
    });
    if (visual.length < 2) continue;
    // overlays are intentional when anything toggles visibility / z-order / is styled (triggers may do it)
    if (visual.some((c) => attr(c, 'Visibility') || attr(c, 'Panel.ZIndex') || attr(c, 'Style') || attr(c, 'Opacity') || attr(c, 'IsHitTestVisible'))) continue;
    for (const c of visual.slice(1)) out.push({ id: 'gridOverlap', code: F.code, message: `<${c.name.local}> and <${visual[0].name.local}> both sit in the default cell (row 0, column 0) of a Grid that has several rows/columns. Set Grid.Row / Grid.Column.`, range: nameTagRange(c), hit: c.startTag, el: c, other: visual[0] });
  }
}

function setters(doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.duplicateSetter;
  for (const el of doc.elements) {
    const seen = new Map<string, XamlElement>();
    for (const c of el.children) {
      if (c.isPropertyElement || c.name.local !== 'Setter') continue;
      const prop = attr(c, 'Property')?.value.trim();
      if (!prop) continue;
      const key = `${attr(c, 'TargetName')?.value.trim() ?? ''}|${prop}`;
      const prev = seen.get(key);
      if (prev) out.push({ id: 'duplicateSetter', code: F.code, message: `Property '${prop}' is set twice; this Setter is overridden by the later one.`, range: (attr(prev, 'Property') ?? { valueRange: prev.name.range }).valueRange, hit: prev.range, el: prev, other: c });
      seen.set(key, c);
    }
  }
}

const keyOf = (el: XamlElement): string | undefined => el.attributes.find((a) => a.name.local === 'Key' && a.name.prefix === 'x')?.value.trim();
const refOf = (a: XamlAttribute | undefined): string | undefined => /^\{\s*(?:Static|Dynamic)Resource\s+(?:ResourceKey\s*=\s*)?([^\s,}]+)\s*\}$/.exec(a?.value.trim() ?? '')?.[1];

function basedOnCycles(doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.basedOnCycle;
  const styles = doc.elements.filter((e) => !e.isPropertyElement && e.name.local === 'Style' && keyOf(e));
  if (!styles.length) return;
  const byKey = new Map(styles.map((s) => [keyOf(s)!, s]));
  for (const s of styles) {
    const based = attr(s, 'BasedOn');
    let cur = refOf(based);
    const seen = new Set<string>([keyOf(s)!]);
    while (cur) {
      if (cur === keyOf(s)) {
        out.push({ id: 'basedOnCycle', code: F.code, message: `Style '${keyOf(s)}' is (indirectly) based on itself — WPF throws when this dictionary loads.`, range: based!.valueRange, hit: based!.fullRange, el: s, attr: based });
        break;
      }
      if (seen.has(cur)) break;
      seen.add(cur);
      const next = byKey.get(cur);
      cur = next ? refOf(attr(next, 'BasedOn')) : undefined;
    }
  }
}

function expandedEmpty(doc: XamlDocument, out: Finding[]): void {
  const F = INSPECTIONS.expandedEmpty;
  for (const el of doc.elements) {
    if (el.selfClosing || !el.endTag || el.unclosed || el.children.length || el.text.length) continue;
    if (doc.text.slice(el.startTag.end, el.endTag.start).trim() !== '') continue;
    if (el.preserveSpace || /\sxml:space\s*=/.test(doc.text.slice(el.startTag.start, el.startTag.end))) continue;
    out.push({ id: 'expandedEmpty', code: F.code, message: `<${el.name.full}></${el.name.full}> can be written as <${el.name.full} />.`, range: nameTagRange(el), hit: el.range, el });
  }
}

/** All document-local findings, optionally limited to `only` rules. */
export function findInspections(env: InspectEnv, doc: XamlDocument, only?: ReadonlySet<InspectionId>): Finding[] {
  const out: Finding[] = [];
  const on = (id: InspectionId): boolean => !only || only.has(id);
  if (on('virtualization')) virtualization(env, doc, out);
  if (on('redundantAttribute') || on('simplifyThickness')) redundantAttributes(env, doc, out);
  if (on('redundantContainer')) redundantContainers(env, doc, out);
  if (on('emptyText')) emptyTexts(doc, out);
  if (on('gridOverlap')) gridOverlap(env, doc, out);
  if (on('duplicateSetter')) setters(doc, out);
  if (on('basedOnCycle')) basedOnCycles(doc, out);
  if (on('expandedEmpty')) expandedEmpty(doc, out);
  return only ? out.filter((f) => only.has(f.id)) : out;
}

/** Markers for the language service. `lowPower` (Power Save) keeps only the O(n) structural rules that are cheap. */
export function inspectionDiagnostics(env: InspectEnv, doc: XamlDocument, sevOf: (id: InspectionId) => Sev, lowPower = false): XamlDiagnostic[] {
  const active = new Set<InspectionId>();
  for (const id of INSPECTION_IDS) {
    if (id === 'unusedResource') continue;
    if (lowPower && (id === 'gridOverlap' || id === 'emptyText' || id === 'expandedEmpty')) continue;
    if (sevOf(id) !== 'off') active.add(id);
  }
  if (!active.size) return [];
  const out: XamlDiagnostic[] = [];
  for (const f of findInspections(env, doc, active)) {
    const sev = sevOf(f.id);
    if (sev === 'off') continue;
    out.push({ range: f.range, message: f.message, code: f.code, severity: sev, unnecessary: !!f.unnecessary });
  }
  return out;
}
