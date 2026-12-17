import type { Catalog } from '../catalog/catalog';
import { KNOWN_XMLNS, NS_BLEND, NS_MC, NS_PRESENTATION, NS_XAML } from '../catalog/schema';
import type { CatalogType, PropDef } from '../catalog/schema';
import { namespaceScope } from '../parser/queries';
import type { Range, XamlDocument, XamlElement } from '../parser/types';
import type { CompletionContext } from './context';
import { itemTypeOf, resolveElement } from './resolve';
import type { CompletionEntry, XamlSettings } from './types';

type ElementCtx = Extract<CompletionContext, { kind: 'element' }>;
type EndTagCtx = Extract<CompletionContext, { kind: 'endTag' }>;
type AttrCtx = Extract<CompletionContext, { kind: 'attributeName' }>;

const POPULAR = new Set([
  'Grid', 'StackPanel', 'Button', 'TextBlock', 'TextBox', 'Border', 'Label', 'ComboBox', 'ListBox', 'CheckBox', 'Image', 'DockPanel', 'WrapPanel', 'ScrollViewer', 'ListView', 'DataGrid',
  'TabControl', 'TabItem', 'Menu', 'MenuItem', 'Setter', 'Style', 'ColumnDefinition', 'RowDefinition', 'ResourceDictionary', 'Canvas', 'Rectangle', 'Ellipse', 'ContentControl', 'ItemsControl',
]);
const COMMON_ATTRS = new Set([
  'x:Name', 'Name', 'Width', 'Height', 'Margin', 'Content', 'Text', 'Grid.Row', 'Grid.Column', 'Background', 'Foreground', 'Padding', 'HorizontalAlignment', 'VerticalAlignment',
  'Visibility', 'IsEnabled', 'Title', 'Header', 'ItemsSource', 'Command', 'FontSize', 'Style', 'x:Key', 'TargetType', 'Source', 'DataContext',
]);
const ROOT_SNIPPETS: { name: string; extra: string }[] = [
  { name: 'Window', extra: '\n        Title="$1" Height="450" Width="800"' },
  { name: 'Page', extra: '\n      Title="$1"' },
  { name: 'UserControl', extra: '\n             d:DesignHeight="450" d:DesignWidth="800"' },
  { name: 'ResourceDictionary', extra: '' },
  { name: 'Application', extra: '\n             StartupUri="MainWindow.xaml"' },
];

export const CAP = 300;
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
      if (t.isAbstract || t.kind === 'enum') continue;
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
        if (used.has(name) || d.attached) continue;
        if (d.kind && d.kind !== 'brush' && !d.type.endsWith('[]')) continue;
        const label = `${parent.name.full}.${name}`;
        out.push({
          label, kind: 'property', insertText: label, detail: `property element · ${d.type}`, documentation: d.doc, sortText: `1p${name}`, range, commitCharacters: ['>', ' '],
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

export function completeAttributes(cat: Catalog, doc: XamlDocument, ctx: AttrCtx, s: XamlSettings): CompletionEntry[] {
  const out: CompletionEntry[] = [];
  const el = ctx.element;
  const range = ctx.range;
  const isRoot = !el.parent;
  const info = resolveElement(cat, el);
  const scope = namespaceScope(el);
  const add = (e: CompletionEntry): void => {
    if (!ctx.existing.has(e.label)) out.push(e);
  };
  const sortKey = (group: string, label: string): string => `${group}${COMMON_ATTRS.has(label) ? '0' : '1'}${label}`;

  if (el.isPropertyElement) return out;
  if (info.type) {
    for (const [name, ref] of cat.props(info.type)) {
      if (ref.def.type.endsWith('[]')) continue;
      add(attrEntry(name, 'property', range, ctx, s, { detail: `${ref.def.type} · ${ref.owner.name}`, documentation: ref.def.doc, sortText: sortKey('1', name) }));
    }
    for (const [name, ref] of cat.events(info.type)) {
      add(attrEntry(name, 'event', range, ctx, s, { detail: `⚡ event (${ref.def.args})`, documentation: ref.def.doc ?? `Raised by ${ref.owner.name}.`, sortText: sortKey('2', name) }));
    }
  }
  if (info.nsId === 'presentation' || !info.nsId || info.type) {
    const parentInfo = el.parent && !el.parent.isPropertyElement ? resolveElement(cat, el.parent) : null;
    for (const a of cat.allAttached()) {
      const label = `${a.owner.name}.${a.name}`;
      const relevant = parentInfo?.type ? cat.isSubtype(parentInfo.type, a.owner.name) : false;
      add(attrEntry(label, 'property', range, ctx, s, {
        detail: `attached · ${a.def.type}`, documentation: `${a.def.doc ?? ''}${a.def.doc ? '\n\n' : ''}Attached property of ${a.owner.name}.`, sortText: sortKey(relevant ? '1' : '3', label),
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
        add(attrEntry(label, 'keyword', range, ctx, s, { detail: 'directive', documentation: d.doc, sortText: sortKey('1', label) }));
      }
    } else if (nsId !== 'presentation' && nsId !== 'system') {
      for (const t of cat.typesIn(nsId)) {
        for (const [name, d] of Object.entries(t.props ?? {})) {
          if (!d.attached) continue;
          const label = `${prefix}:${t.name}.${name}`;
          add(attrEntry(label, 'property', range, ctx, s, { detail: `attached · ${d.type}`, documentation: d.doc, sortText: sortKey('3', label) }));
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
