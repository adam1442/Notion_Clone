import type { Catalog } from '../catalog/catalog';
import { KNOWN_XMLNS, NS_BLEND, NS_MC, NS_PRESENTATION, NS_XAML } from '../catalog/schema';
import type { CatalogType, PropDef } from '../catalog/schema';
import { namespaceScope } from '../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../parser/types';
import type { CompletionContext } from './context';
import { attachedApplicability, attachedParent, isAttachedRelevant } from './attached';
import { itemTypeOf, resolveElement } from './resolve';
import type { CompletionEntry, XamlSettings } from './types';
import { newerThanProject, sinceLabel } from './wpfVersion';

type ElementCtx = Extract<CompletionContext, { kind: 'element' }>;
type EndTagCtx = Extract<CompletionContext, { kind: 'endTag' }>;
type AttrCtx = Extract<CompletionContext, { kind: 'attributeName' }>;

const POPULAR = new Set([
  'Grid', 'StackPanel', 'Button', 'TextBlock', 'TextBox', 'Border', 'Label', 'ComboBox', 'ListBox', 'CheckBox', 'Image', 'DockPanel', 'WrapPanel', 'ScrollViewer', 'ListView', 'DataGrid',
  'TabControl', 'TabItem', 'Menu', 'MenuItem', 'Setter', 'Style', 'ColumnDefinition', 'RowDefinition', 'ResourceDictionary', 'Canvas', 'Rectangle', 'Ellipse', 'ContentControl', 'ItemsControl',
]);
/** Fallback "common" list for types without an `@common` line in the DSL (ordered). */
const COMMON_FALLBACK = [
  'x:Name', 'Name', 'Width', 'Height', 'Margin', 'Content', 'Text', 'Grid.Row', 'Grid.Column', 'Background', 'Foreground', 'Padding', 'HorizontalAlignment', 'VerticalAlignment',
  'Visibility', 'IsEnabled', 'Title', 'Header', 'ItemsSource', 'Command', 'FontSize', 'Style', 'x:Key', 'TargetType', 'Source', 'DataContext',
];
const LAYOUT = new Set(['Margin', 'Padding', 'Width', 'Height', 'MinWidth', 'MinHeight', 'MaxWidth', 'MaxHeight', 'HorizontalAlignment', 'VerticalAlignment', 'HorizontalContentAlignment', 'VerticalContentAlignment', 'FlowDirection', 'ClipToBounds', 'LayoutTransform', 'UseLayoutRounding', 'SnapsToDevicePixels', 'Orientation', 'ItemWidth', 'ItemHeight', 'Rows', 'Columns', 'FirstColumn', 'LastChildFill', 'Stretch', 'StretchDirection', 'SizeToContent', 'TextWrapping', 'TextTrimming', 'Left', 'Top']);
const DATA = new Set(['ItemsSource', 'DataContext', 'ItemTemplate', 'ItemTemplateSelector', 'ItemContainerStyle', 'ItemStringFormat', 'DisplayMemberPath', 'SelectedItem', 'SelectedItems', 'SelectedValue', 'SelectedValuePath', 'SelectedIndex', 'Items', 'ContentTemplate', 'ContentTemplateSelector', 'ContentStringFormat', 'HeaderTemplate', 'HeaderStringFormat', 'Binding', 'GroupStyle', 'IsSynchronizedWithCurrentItem', 'DataType', 'Text', 'Value']);
const APPEARANCE_RE = /Brush$|^Font|^Stroke|^Fill$|Transform|^Opacity|^Effect$|Template$|^Style$|^Background$|^Foreground$|^Cursor$|^CornerRadius$|^Border|^Clip$|^Visibility$|^Icon$|^Geometry$|^Data$|^Source$|^Padding$/;
const DESIGN_PROPS = ['Background', 'Foreground', 'Visibility', 'ItemsSource', 'Text', 'Content', 'Width', 'Height', 'MinWidth', 'MinHeight', 'Margin', 'Padding', 'FontSize', 'IsEnabled', 'Opacity', 'Source', 'Header', 'Title', 'HorizontalAlignment', 'VerticalAlignment', 'SelectedItem', 'IsChecked', 'Fill', 'Stroke'];

type Group = '1' | '2' | '3' | '4';
/** Common → Layout(1) → Appearance(2) → Behavior(3) → Data(4) → Events(5) → Attached(6) → Directives(7) → xmlns(8) → not applicable(9). */
export function groupOf(name: string): Group {
  if (DATA.has(name)) return '4';
  if (LAYOUT.has(name)) return '1';
  if (APPEARANCE_RE.test(name) && !name.startsWith('ItemTemplate')) return '2';
  return '3';
}

function commonFor(cat: Catalog, t: CatalogType | undefined): Map<string, number> {
  let list: string[] = COMMON_FALLBACK;
  if (t) for (const x of cat.chain(t).types) if (x.common) { list = x.common; break; }
  return new Map(list.map((n, i) => [n, i]));
}
const ROOT_SNIPPETS: { name: string; extra: string }[] = [
  { name: 'Window', extra: '\n        Title="$1" Height="450" Width="800"' },
  { name: 'Page', extra: '\n      Title="$1"' },
  { name: 'UserControl', extra: '\n             d:DesignHeight="450" d:DesignWidth="800"' },
  { name: 'ResourceDictionary', extra: '' },
  { name: 'Application', extra: '\n             StartupUri="MainWindow.xaml"' },
];

/** Hard cap of one answer. Must stay above the element list (≈ 400 catalog types + project types), or `local:` types get cut off. */
export const CAP = 900;
const ATTR_COMMIT = ['='];
const ELEM_COMMIT = [' ', '>', '/'];

const typeDoc = (cat: Catalog, t: CatalogType): string => {
  const chain = cat.chain(t).types.slice(1, 5).map((x) => x.name);
  return `${t.doc ?? ''}${chain.length ? `${t.doc ? '\n\n' : ''}Base: ${chain.join(' → ')}` : ''}`;
};

function expectedChild(cat: Catalog, el: XamlElement): { base: string | null; any: boolean } {
  const info = resolveElement(cat, el);
  let def: PropDef | undefined;
  if (el.isPropertyElement) def = info.prop?.def;
  else if (info.type) def = cat.contentOf(info.type)?.def;
  if (!def) return { base: null, any: true };
  const base = itemTypeOf(def.type) ?? def.type;
  if (!cat.findType(base) || base === 'object') return { base, any: true };
  return { base, any: false };
}

const isResourceContext = (cat: Catalog, el: XamlElement): boolean => {
  const info = resolveElement(cat, el);
  return (!el.isPropertyElement && info.type?.name === 'ResourceDictionary') || (el.isPropertyElement && el.propName === 'Resources');
};

export function completeElements(cat: Catalog, doc: XamlDocument, ctx: ElementCtx): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  const { parent, range } = ctx;
  if (!parent) {
    const partial = range.start - 1;
    if (doc.roots.some((r) => r.startTag.start !== partial)) return out;
    const decl = `xmlns="${NS_PRESENTATION}"\n        xmlns:x="${NS_XAML}"`;
    for (const r of ROOT_SNIPPETS) {
      const d = r.name === 'UserControl' ? `${decl}\n        xmlns:mc="${NS_MC}"\n        xmlns:d="${NS_BLEND}"\n        mc:Ignorable="d"` : decl;
      const body = r.name === 'ResourceDictionary' || r.name === 'Application' ? '$0' : '\n    $0\n';
      out.push({
        label: r.name, kind: 'class', insertText: `${r.name} ${d}${r.extra}>${body}</${r.name}>`, isSnippet: true, detail: 'Root element with xmlns declarations',
        documentation: cat.getType('presentation', r.name)?.doc, sortText: `0a${r.name}`, range, commitCharacters: ELEM_COMMIT,
      });
    }
    return out;
  }
  if (ctx.prefix.includes('.')) return completePropertyElements(cat, parent, ctx);
  const exp = expectedChild(cat, parent);
  const resCtx = isResourceContext(cat, parent);
  const scope = namespaceScope(parent);
  const seenPrefix = new Set<string>();
  for (const [prefix, uri] of scope) {
    const nsId = cat.nsIdForUri(uri);
    if (!nsId || seenPrefix.has(nsId)) continue;
    if (nsId === 'mc' || nsId === 'xml' || nsId === 'blend') continue;
    seenPrefix.add(nsId);
    const pre = prefix ? `${prefix}:` : '';
    for (const t of cat.typesIn(nsId)) {
      // source-backed project types are offered by the project contributor (ranking, xmlns edits)
      if (t.isAbstract || t.kind === 'enum' || t.ns.startsWith('cs:')) continue;
      if (t.isMarkupExtension && !(t.name === 'MultiBinding' || nsId === 'xaml')) continue;
      if (nsId === 'presentation' && t.kind === 'ext' && t.name !== 'MultiBinding') continue;
      if (!t.base && t.kind === 'other' && !t.contentProperty && nsId === 'presentation' && /Service$|^(Validation|Mouse|KeyboardNavigation|FocusManager|AutomationProperties|RenderOptions|TextOptions|SpellCheck)$/.test(t.name)) continue;
      const matches = exp.any || (exp.base !== null && cat.isSubtype(t, exp.base));
      let rank = matches ? '0' : '2';
      if (resCtx && nsId !== 'xaml') rank = '0';
      const label = `${pre}${t.name}`;
      out.push({
        label, kind: 'class', insertText: label, detail: nsId === 'presentation' ? t.kind : `${t.kind} · ${nsId}`, documentation: typeDoc(cat, t),
        sortText: `${rank}${POPULAR.has(t.name) ? 'a' : 'b'}${label}`, range, commitCharacters: ELEM_COMMIT,
      });
    }
  }
  if (!parent.isPropertyElement) {
    const info = resolveElement(cat, parent);
    if (info.type) {
      const used = new Set<string>();
      for (const c of parent.children) if (c.isPropertyElement) used.add(c.propName);
      for (const a of parent.attributes) used.add(a.name.local);
      for (const [name, ref] of cat.props(info.type)) {
        const d = ref.def;
        if (used.has(name) || d.attached || d.readOnlyDP || d.hidden) continue;
        if (d.kind && d.kind !== 'brush' && d.kind !== 'gridLengthList' && !d.type.endsWith('[]')) continue;
        const label = `${parent.name.full}.${name}`;
        out.push({
          label, kind: 'property', insertText: label, detail: `property element · ${d.type}`, documentation: d.doc, sortText: name === 'Resources' ? `00${name}` : `01${name}`, range, commitCharacters: ['>', ' '],
          deprecated: d.obsolete,
        });
      }
    }
  }
  return out;
}

export function completeEndTag(ctx: EndTagCtx): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  const seen = new Set<string>();
  ctx.open.forEach((el, i) => {
    const n = el.name.full;
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push({
      label: n, kind: 'class', insertText: ctx.hasGt ? n : `${n}>`, detail: `Close <${n}>`, sortText: String(i).padStart(3, '0'), range: ctx.range, preselect: i === 0,
    });
  });
  return out;
}

function attrEntry(label: string, kind: CompletionEntry['kind'], range: Range, ctx: AttrCtx, s: XamlSettings, extra: Partial<CompletionEntry>): CompletionEntry {
  const bare = ctx.hasEquals;
  const insertText = bare ? label : s.snippetAttributes ? `${label}="$1"` : `${label}=""`;
  return {
    label, kind, range, insertText, isSnippet: !bare && s.snippetAttributes, sortText: `9${label}`, commitCharacters: ATTR_COMMIT, retrigger: !bare && s.snippetAttributes, ...extra,
  };
}

/** `<Window.|` / `<Grid.|`: only the property elements of that type (+ attached ones that are legal here). */
function completePropertyElements(cat: Catalog, parent: XamlElement, ctx: ElementCtx): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  const dot = ctx.prefix.indexOf('.');
  const typed = ctx.prefix.slice(0, dot);
  const colon = typed.indexOf(':');
  const nsPrefix = colon < 0 ? '' : typed.slice(0, colon);
  const ownerName = colon < 0 ? typed : typed.slice(colon + 1);
  const nsId = cat.nsIdForUri(namespaceScope(parent).get(nsPrefix));
  const owner = nsId ? cat.getType(nsId, ownerName) : undefined;
  if (!owner) return out;
  const pinfo = resolveElement(cat, parent);
  const fits = !parent.isPropertyElement && !!pinfo.type && cat.isSubtype(pinfo.type, owner.name);
  const used = new Set<string>();
  for (const c of parent.children) if (c.isPropertyElement) used.add(c.propName);
  for (const a of parent.attributes) used.add(a.name.local);
  for (const [name, ref] of cat.props(owner)) {
    const d = ref.def;
    if (used.has(name) || d.readOnlyDP || d.hidden) continue;
    if (d.kind && d.kind !== 'brush' && d.kind !== 'gridLengthList' && !d.type.endsWith('[]')) continue;
    const label = `${typed}.${name}`;
    out.push({
      label, kind: 'property', insertText: label, detail: `property element · ${d.type}${ref.owner === owner ? '' : ` · from ${ref.owner.name}`}`, documentation: d.doc,
      sortText: `${fits ? '0' : '2'}${name === 'Resources' ? '0' : '1'}${name}`, range: ctx.range, commitCharacters: ['>', ' '], deprecated: d.obsolete,
    });
  }
  for (const ref of [...cat.allAttached(), ...(nsId?.startsWith('cs:') ? cat.attachedOf(owner) : [])]) {
    if (ref.owner !== owner || ref.def.readOnlyDP) continue;
    const ok = attachedApplicability(cat, ref, parent, parent.parent ? attachedParent(cat, parent) : { known: false });
    out.push({
      label: `${typed}.${ref.name}`, kind: 'property', insertText: `${typed}.${ref.name}`, detail: `attached property element · ${ref.def.type}${ok.ok ? '' : ' · ⚠ not applicable here'}`, documentation: ref.def.doc,
      sortText: `${ok.ok ? '3' : '9'}${ref.name}`, range: ctx.range, commitCharacters: ['>', ' '],
    });
  }
  return out;
}

const verText = (since: CatalogType['since'] | PropDef['since'], major: number | undefined): string => {
  const v = newerThanProject(since, major);
  return v === 'yes' && since ? `⚠ needs ${sinceLabel(since)}+ (project targets .NET ${major}) · ` : '';
};

export function completeAttributes(cat: Catalog, doc: XamlDocument, ctx: AttrCtx, s: XamlSettings, wpfMajor?: number): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  const el = ctx.element;
  const range = ctx.range;
  const isRoot = !el.parent;
  const info = resolveElement(cat, el);
  const scope = namespaceScope(el);
  const add = (e: CompletionEntry): void => {
    if (!ctx.existing.has(e.label)) out.push(e);
  };
  const common = commonFor(cat, info.type);
  const sortKey = (group: string, label: string): string => {
    const ci = common.get(label);
    return ci !== undefined ? `0${String(ci).padStart(2, '0')}${label}` : `${group}${label}`;
  };
  const typedDot = ctx.prefix.indexOf('.');
  const typedOwner = typedDot > 0 ? ctx.prefix.slice(0, typedDot) : null;

  if (el.isPropertyElement) return out;
  if (info.type) {
    const usedElems = new Set<string>();
    for (const c of el.children) if (c.isPropertyElement) usedElems.add(c.propName);
    for (const [name, ref] of cat.props(info.type)) {
      const d = ref.def;
      if (d.readOnlyDP || d.hidden) continue;
      const shorthand = d.kind === 'gridLengthList';
      if (d.type.endsWith('[]') && !shorthand) continue;
      if (shorthand && usedElems.has(name)) continue;
      const from = ref.owner === info.type ? '' : ` · from ${ref.owner.name}`;
      const warn = verText(shorthand ? d.shorthandSince : d.since, wpfMajor);
      const e = attrEntry(name, 'property', range, ctx, s, {
        detail: `${warn}${shorthand ? `string (shorthand)${d.shorthandSince ? ` · ${sinceLabel(d.shorthandSince)}+` : ''}` : d.type}${from}`,
        documentation: d.doc, sortText: sortKey(groupOf(name), name), deprecated: d.obsolete,
      });
      if (shorthand && !ctx.hasEquals && s.snippetAttributes) e.insertText = `${name}="\${1:${name === 'RowDefinitions' ? 'Auto,*' : 'Auto,*'}}"`;
      add(e);
    }
    for (const [name, ref] of cat.events(info.type)) {
      add(attrEntry(name, 'event', range, ctx, s, { detail: `⚡ event (${ref.def.args})${ref.owner === info.type ? '' : ` · from ${ref.owner.name}`}`, documentation: ref.def.doc ?? `Raised by ${ref.owner.name}.`, sortText: sortKey('5', name) }));
    }
  }
  if (info.nsId === 'presentation' || !info.nsId || info.type) {
    const parentInfo = attachedParent(cat, el);
    for (const a of cat.allAttached()) {
      if (a.def.readOnlyDP || a.def.hidden) continue;
      const label = `${a.owner.name}.${a.name}`;
      const explicit = typedOwner !== null && typedOwner === a.owner.name;
      const verdict = attachedApplicability(cat, a, el, parentInfo);
      if (!explicit && (!verdict.ok || !isAttachedRelevant(cat, a, el))) continue;
      const kids = a.def.attachedFor?.children;
      const applies = kids?.length ? `Applies to ${a.def.attachedFor?.descendants ? 'descendants' : 'children'} of ${kids.join(' / ')}.` : '';
      const direct = !!kids?.length && verdict.ok && parentInfo.known;
      const ord = Object.keys(a.owner.props ?? {}).indexOf(a.name);
      add(attrEntry(label, 'property', range, ctx, s, {
        detail: `${verdict.ok ? '' : '⚠ not applicable here · '}attached · ${a.def.type}`,
        documentation: [a.def.doc, applies, `Attached property of ${a.owner.name}.`, verdict.ok ? '' : verdict.reason].filter(Boolean).join('\n\n'),
        sortText: verdict.ok ? (direct ? `0${String(50 + ord).padStart(2, '0')}${label}` : sortKey('6', label)) : `9${label}`,
      }));
    }
  }
  for (const [prefix, uri] of scope) {
    const nsId = cat.nsIdForUri(uri);
    if (!nsId || prefix === 'xml') continue;
    if (nsId === 'xaml' || nsId === 'blend' || nsId === 'mc') {
      for (const [name, d] of cat.directivesOf(nsId)) {
        if (nsId === 'xaml' && (name === 'Class' || name === 'ClassModifier' || name === 'Subclass') && !isRoot) continue;
        if (nsId === 'mc' && !isRoot) continue;
        if (nsId === 'blend' && (name === 'DesignWidth' || name === 'DesignHeight') && !isRoot) continue;
        const label = `${prefix}:${name}`;
        add(attrEntry(label, 'keyword', range, ctx, s, { detail: 'directive', documentation: d.doc, sortText: sortKey('7', label) }));
      }
      if (nsId === 'blend' && info.type) {
        // design-time override of any common property: d:Background, d:Visibility, d:ItemsSource, d:Text …
        const props = cat.props(info.type);
        for (const n of DESIGN_PROPS) {
          const ref = props.get(n);
          if (!ref || ref.def.readOnlyDP || ref.def.type.endsWith('[]')) continue;
          add(attrEntry(`${prefix}:${n}`, 'property', range, ctx, s, { detail: `design-time value · ${ref.def.type}`, documentation: `Value used only in the designer instead of ${n}.`, sortText: `7d${n}` }));
        }
      }
    } else if (nsId !== 'presentation' && nsId !== 'system') {
      for (const t of cat.typesIn(nsId)) {
        for (const [name, d] of Object.entries(t.props ?? {})) {
          if (!d.attached || d.hidden || d.readOnlyDP) continue;
          const label = `${prefix}:${t.name}.${name}`;
          if (t.ns.startsWith('cs:') && typedOwner !== `${prefix}:${t.name}` && !attachedApplicability(cat, { name, def: d, owner: t }, el).ok) continue;
          add(attrEntry(label, 'property', range, ctx, s, { detail: `attached · ${d.type}`, documentation: d.doc, sortText: `9${label}`, deprecated: d.obsolete }));
        }
      }
    }
  }
  if (isRoot || ctx.prefix.startsWith('x')) {
    const declared = new Set(el.attributes.filter((a) => a.isNamespaceDecl).map((a) => a.name.full));
    const mk = (prefix: string, uri: string, doc: string): void => {
      const name = prefix ? `xmlns:${prefix}` : 'xmlns';
      if (declared.has(name)) return;
      add({
        label: name, kind: 'module', range, insertText: `${name}="${uri}"`, detail: 'xmlns declaration', documentation: doc, sortText: `8${name}`, commitCharacters: ATTR_COMMIT,
        filterText: name,
      });
    };
    for (const k of KNOWN_XMLNS) if (k.prefix) mk(k.prefix, k.uri, k.doc);
    for (const [p, u] of cat.suggestedPrefixes()) mk(p, u, 'From an extra catalog.');
    mk('sys', 'clr-namespace:System;assembly=mscorlib', 'System namespace (String, Double, Int32, …).');
    mk('local', 'clr-namespace:', 'Types of the current project.');
  }
  return out;
}
